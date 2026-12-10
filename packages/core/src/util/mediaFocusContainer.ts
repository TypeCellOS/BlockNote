import { isDOMNode } from "./browser.js";

function togglePlayback(player: HTMLMediaElement) {
  if (!player.paused) {
    player.pause();
    return;
  }
  void player.play().catch((error: unknown) => {
    // A blocked, unsupported, or interrupted play request leaves the native
    // controls available for another attempt.
    if (
      !(
        error instanceof DOMException &&
        ["NotAllowedError", "NotSupportedError", "AbortError"].includes(
          error.name,
        )
      )
    ) {
      throw error;
    }
  });
}

/** Keep Tab navigation native inside the player's browser-owned controls. */
export function markMediaFocusContainer(group: HTMLElement | null) {
  if (!group || group.hasAttribute("data-focus-container")) {
    return;
  }
  const player = group.querySelector("audio") ?? group.querySelector("video");
  if (!player) {
    return;
  }

  group.setAttribute("data-focus-container", "");
  group.tabIndex = -1;
  const end = group.ownerDocument.createElement("span");
  end.tabIndex = 0;
  function focusGroup() {
    group?.focus({ preventScroll: true });
  }
  end.onfocus = focusGroup;

  group.addEventListener("focusin", () => {
    if (!group.closest("[data-focus-cycle]") || end.parentNode) {
      return;
    }
    group.tabIndex = 0;
    group.append(end);
  });
  group.addEventListener("focusout", (event) => {
    if (
      !(isDOMNode(event.relatedTarget) && group.contains(event.relatedTarget))
    ) {
      group.tabIndex = -1;
      end.remove();
    }
  });
  group.addEventListener("keydown", (event) => {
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
  });
  // ProseMirror also handles printable keypresses when a node is selected.
  group.addEventListener("keypress", (event) => {
    if (end.parentNode) {
      event.stopPropagation();
    }
  });
}
