import { createExtension } from "../../editor/BlockNoteExtension.js";
import { isDOMHTMLElement } from "../../util/browser.js";
import { enableMediaFocusCycle } from "./media.js";

const selector = "[data-focus-container]";
let nextDescriptionId = 0;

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

    const description = dom.ownerDocument.createElement("div");
    description.id = `bn-focus-instructions-${nextDescriptionId++}`;
    description.textContent = editor.dictionary.focus_navigation.instructions;
    // Visually hidden, but still exposed as the editor's accessible description.
    Object.assign(description.style, {
      position: "absolute",
      width: "1px",
      height: "1px",
      overflow: "hidden",
      clipPath: "inset(50%)",
      whiteSpace: "nowrap",
    });

    function setDescribedBy(enabled: boolean) {
      const ids = (dom.getAttribute("aria-describedby") ?? "")
        .split(/\s+/)
        .filter((id) => id && id !== description.id);
      if (enabled) {
        ids.push(description.id);
      }
      if (ids.length > 0) {
        dom.setAttribute("aria-describedby", ids.join(" "));
      } else {
        dom.removeAttribute("aria-describedby");
      }
    }

    function disable() {
      observer.disconnect();
      cleanups.forEach((cleanup) => cleanup());
      cleanups.clear();
      setDescribedBy(false);
      description.remove();
    }

    function setEditable(editable: boolean) {
      if (editable) {
        if (!description.isConnected) {
          dom.after(description);
        }
        setDescribedBy(true);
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
