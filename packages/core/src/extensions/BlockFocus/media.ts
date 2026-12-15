import { isDOMNode } from "../../util/browser.js";

function togglePlayback(player: HTMLMediaElement) {
  if (!player.paused) {
    player.pause();
    return;
  }
  void player.play().catch((error: unknown) => {
    // A blocked, unsupported, or interrupted play request leaves the native
    // controls available for another attempt.
    if (!(
      error instanceof DOMException &&
      ["NotAllowedError", "NotSupportedError", "AbortError"].includes(
        error.name,
      )
    )) {
      throw error;
    }
  });
}

/** Let the browser tab through the player's native controls while the group is active. */
export function enableMediaFocusCycle(group: HTMLElement) {
  const player = group.querySelector("audio") ?? group.querySelector("video");
  if (!player) {
    return;
  }
  group.tabIndex = -1;
  player.tabIndex = -1;
  const end = group.ownerDocument.createElement("span");
  end.tabIndex = 0;
  function focusGroup() {
    group.focus({ preventScroll: true });
  }
  end.onfocus = focusGroup;

  const controller = new AbortController();
  const { signal } = controller;

  group.addEventListener(
    "focusin",
    () => {
      if (!end.parentNode) {
        player.removeAttribute("tabindex");
        group.tabIndex = 0;
        group.append(end);
      }
    },
    { signal },
  );
  group.addEventListener(
    "focusout",
    ({ relatedTarget }) => {
      if (!(isDOMNode(relatedTarget) && group.contains(relatedTarget))) {
        group.tabIndex = -1;
        player.tabIndex = -1;
        end.remove();
      }
    },
    { signal },
  );

  group.addEventListener(
    "keydown",
    (event) => {
      if (!end.parentNode) {
        return;
      }
      // ProseMirror must not consume playback keys or indent on Tab.
      event.stopPropagation();
      if (event.target !== group) {
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        player.focus();
      } else if (event.key === "Tab" && event.shiftKey) {
        // Let the browser Tab backward from the guard to its last native control.
        end.onfocus = null;
        end.focus({ preventScroll: true });
        end.onfocus = focusGroup;
      } else if (event.key === " ") {
        event.preventDefault();
        if (!event.repeat) {
          togglePlayback(player);
        }
      }
    },
    { signal },
  );
  // ProseMirror also handles printable keypresses when a node is selected.
  group.addEventListener(
    "keypress",
    (event) => {
      if (end.parentNode) {
        event.stopPropagation();
      }
    },
    { signal },
  );

  return () => {
    controller.abort();
    group.removeAttribute("tabindex");
    player.removeAttribute("tabindex");
    end.remove();
  };
}
