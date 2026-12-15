import { createExtension } from "../../editor/BlockNoteExtension.js";
import { isDOMHTMLElement } from "../../util/browser.js";
import { enableMediaFocusCycle } from "./media.js";

const selector = "[data-focus-container]";

function keepTabOnControl(event: KeyboardEvent) {
  if (event.key === "Tab" && event.target === event.currentTarget) {
    event.preventDefault();
    event.stopPropagation();
  }
}

function enableFocusCycle(container: HTMLElement) {
  if (container.dataset.focusContainer === "media") {
    return enableMediaFocusCycle(container);
  }

  const tabIndex = container.getAttribute("tabindex");
  container.tabIndex = -1;
  container.addEventListener("keydown", keepTabOnControl);
  return () => {
    container.removeEventListener("keydown", keepTabOnControl);
    if (tabIndex === null) {
      container.removeAttribute("tabindex");
    } else {
      container.setAttribute("tabindex", tabIndex);
    }
  };
}

export const BlockFocusExtension = createExtension(({ editor }) => ({
  key: "blockFocus",
  mount({ dom }) {
    if (!dom.closest("[data-focus-cycle]")) {
      return;
    }
    const cleanups = new Map<HTMLElement, () => void>();

    function update(container: HTMLElement) {
      if (container.closest(".bn-editor") !== dom) {
        cleanups.get(container)?.();
        cleanups.delete(container);
      } else if (!cleanups.has(container)) {
        const cleanup = enableFocusCycle(container);
        if (cleanup) {
          cleanups.set(container, cleanup);
        }
      }
    }

    function updateSubtree(node: Node) {
      if (!isDOMHTMLElement(node)) {
        return;
      }
      if (node.matches(selector)) {
        update(node);
      }
      node.querySelectorAll<HTMLElement>(selector).forEach(update);
    }

    // Node views can add controls without a document change, e.g. when a
    // toggle opens. Only inspect the subtrees that were added or removed.
    const observer = new MutationObserver((changes) => {
      for (const change of changes) {
        change.removedNodes.forEach(updateSubtree);
        change.addedNodes.forEach(updateSubtree);
      }
    });

    function disable() {
      observer.disconnect();
      cleanups.forEach((cleanup) => cleanup());
      cleanups.clear();
    }

    function setEditable(editable: boolean) {
      if (editable) {
        dom.querySelectorAll<HTMLElement>(selector).forEach(update);
        observer.observe(dom, { childList: true, subtree: true });
      } else {
        disable();
      }
    }

    setEditable(editor.isEditable);
    const unsubscribe = editor.onEditableChange(setEditable);
    return () => {
      unsubscribe();
      disable();
    };
  },
}));
