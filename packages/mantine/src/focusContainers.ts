import {
  type BlockNoteEditor,
  type BlockSchema,
  type InlineContentSchema,
  type StyleSchema,
  getBlockElement,
  getBlockElementForNode,
  getBlockInfoNearPos,
  isDOMElement,
} from "@blocknote/core";
import type { KeyboardEvent } from "react";
import { flushSync } from "react-dom";

function available(element: HTMLElement) {
  return (
    element.checkVisibility({ visibilityProperty: true }) &&
    !element.matches(":disabled") &&
    !element.closest("[inert]")
  );
}

function nextStop(
  items: HTMLElement[],
  current: EventTarget | null,
  backwards: boolean,
) {
  if (backwards) {
    items.reverse();
  }
  const index = items.findIndex((item) => item === current);
  return items[index + 1] ?? items[0];
}

function hoverSelection(view: BlockNoteEditor["prosemirrorView"]) {
  const { $head, from, empty } = view.state.selection;
  const atText = $head.parent.inlineContent;
  if (!atText && empty) {
    return;
  }
  // A selected block such as an image has a rendered node but no text caret.
  const node = atText ? view.domAtPos($head.pos).node : view.nodeDOM(from);
  const target = isDOMElement(node) ? node : node?.parentElement;
  if (!target) {
    return;
  }
  const { left, right, top, bottom } = atText
    ? view.coordsAtPos($head.pos)
    : target.getBoundingClientRect();
  target.dispatchEvent(
    new MouseEvent("mousemove", {
      bubbles: true,
      composed: true,
      clientX: (left + right) / 2,
      clientY: (top + bottom) / 2,
    }),
  );
}

function currentBlockElement(view: BlockNoteEditor["prosemirrorView"]) {
  const { selection } = view.state;
  const { block } = getBlockInfoNearPos(
    view.state,
    selection.$head.parent.inlineContent ? selection.head : selection.from,
  );
  return getBlockElementForNode(view, block.beforePos, block.node.attrs.id);
}

// A nested editor or a different editor's portal owns its own shortcuts.
function inRoot(element: Element, root: HTMLElement) {
  return (
    root.contains(element) &&
    element.closest(".bn-root") === root.closest(".bn-root")
  );
}

function domOrder(a: HTMLElement, b: HTMLElement) {
  const order = a.compareDocumentPosition(b);
  if (order & Node.DOCUMENT_POSITION_DISCONNECTED) {
    return 0;
  }
  return order & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
}

export function handleFocusNavigation<
  B extends BlockSchema,
  I extends InlineContentSchema,
  S extends StyleSchema,
>(event: KeyboardEvent<HTMLElement>, editor: BlockNoteEditor<B, I, S>) {
  const target = event.target;
  if ((event.key !== "F6" && event.key !== "Escape") || !isDOMElement(target)) {
    return;
  }
  const view = event.currentTarget;
  const owner = [view, ...editor.portalElements].find((root) =>
    inRoot(target, root),
  );
  if (!owner) {
    return;
  }

  const pmView = editor.headless ? undefined : editor.prosemirrorView;
  const container = target.closest<HTMLElement>("[data-focus-container]");
  if (event.key === "Escape") {
    const popup = target.closest<HTMLElement>('[role="dialog"], [role="menu"]');
    if (popup && owner.contains(popup)) {
      popup.addEventListener(
        "keydown",
        (e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
          }
        },
        { once: true },
      );
      return;
    }
    if (!container || !owner.contains(container) || target === pmView?.dom) {
      return;
    }
    const next = target === container ? pmView?.dom : container;
    if (!next) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (pmView && next === pmView.dom) {
      pmView.focus();
    } else {
      next.focus({ preventScroll: true });
    }
    return;
  }
  if (pmView) {
    // Hover can mount new controls and register portal roots.
    flushSync(() => hoverSelection(pmView));
  }
  const currentBlock = pmView && currentBlockElement(pmView);
  const stops = new Set<HTMLElement>();
  for (const root of [view, ...editor.portalElements]) {
    for (const element of root.querySelectorAll<HTMLElement>(
      "[data-focus-container]",
    )) {
      if (
        root === view &&
        pmView?.dom.contains(element) &&
        element !== pmView.dom &&
        (!currentBlock || getBlockElement(element, pmView) !== currentBlock)
      ) {
        continue;
      }
      if (inRoot(element, root) && available(element)) {
        stops.add(element);
      }
    }
  }

  const next = nextStop(
    Array.from(stops).sort(domOrder),
    container,
    event.shiftKey,
  );
  if (next) {
    event.preventDefault();
    if (pmView && next === pmView.dom) {
      // Restore ProseMirror's selection as well as DOM focus.
      pmView.focus();
    } else {
      next.focus({ preventScroll: true });
    }
  }
}

// Applied by each Mantine UI group. Block controls are individual stops and
// handle Tab themselves, so this only searches the group's own UI controls.
export const focusContainerProps = {
  "data-focus-container": "",
  tabIndex: -1,
  onKeyDownCapture(event: KeyboardEvent<HTMLElement>) {
    const enterContainer =
      event.key === "Enter" && event.target === event.currentTarget;
    if (
      (event.key !== "Tab" && !enterContainer) ||
      event.defaultPrevented ||
      !(event.target instanceof Element) ||
      event.target.closest("[data-focus-container]") !== event.currentTarget
    ) {
      return;
    }
    const items = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>(
        "button, input, select, textarea, a[href], [tabindex]",
      ),
    ).filter(
      (el) =>
        el.tabIndex >= 0 &&
        el.closest("[data-focus-container]") === event.currentTarget &&
        available(el),
    );
    const next = enterContainer
      ? items[0]
      : nextStop(items, event.target, event.shiftKey);
    if (next || event.key === "Tab") {
      event.preventDefault();
      next?.focus();
    }
  },
};
