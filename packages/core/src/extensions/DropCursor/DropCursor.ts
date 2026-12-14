import { Plugin, PluginKey } from "prosemirror-state";
import { dropPoint } from "prosemirror-transform";
import { Decoration, DecorationSet, type EditorView } from "prosemirror-view";
import {
  applyOrientationClasses,
  getBlockDropRect,
  getInlineDropRect,
  getParentOffsets,
  hasExclusionClassname,
  type DropCursorPosition,
} from "./utils.js";
import type { BlockNoteEditor } from "../../editor/BlockNoteEditor.js";
import { createExtension } from "../../editor/BlockNoteExtension.js";
import { isDOMNode } from "../../util/browser.js";
import { getDropIntoChildren } from "./dropIntoChildren.js";
import { MultipleNodeSelection } from "../SideMenu/MultipleNodeSelection.js";
import { getNodeById } from "../../api/nodeUtil.js";
import { readDragSelection } from "../SideMenu/dragSelection.js";

export const DRAG_EXCLUSION_CLASSNAME = "bn-drag-exclude";

/** The block a drop goes into, as the drop cursor shows it. */
type DropInto = { blockId: string; draggedBlocks: any[]; pos: number };

// The state of `dropIntoChildrenPlugin`: the block the drop goes into, if any.
const dropIntoKey = new PluginKey<DropInto | undefined>("dropInto");

/**
 * Context passed to the computeDropPosition hook.
 */
export interface ComputeDropPositionContext {
  editor: BlockNoteEditor<any, any, any>;
  event: DragEvent;
  view: EditorView;
  defaultPosition: DropCursorPosition | null;
}

/**
 * Hooks for customizing drop cursor behavior.
 */
export interface DropCursorHooks {
  /**
   * Compute cursor position and orientation.
   * Return null to prevent dropping (no cursor shown).
   */
  computeDropPosition?: (
    context: ComputeDropPositionContext,
  ) => DropCursorPosition | null;
}

/**
 * Options for the DropCursor extension.
 */
export interface DropCursorOptions {
  width?: number; // Cursor width in pixels (default: 5)
  color?: string | false; // Cursor color (default: "#ddeeff")
  exclude?: string; // CSS class for exclusion (default: "bn-drag-exclude")
  hooks?: DropCursorHooks; // Optional behavior hooks
}

/**
 * Drop cursor visualization based on prosemirror-dropcursor:
 * https://github.com/ProseMirror/prosemirror-dropcursor/blob/master/src/dropcursor.ts
 *
 * Refactored to use BlockNote extension pattern with mount callback and AbortSignal
 * for lifecycle management instead of ProseMirror PluginView.
 */
export const DropCursorExtension = createExtension<
  any,
  {
    dropCursor?: DropCursorOptions;
  }
>(({ editor, options }) => {
  // State
  let cursorPos: DropCursorPosition | null = null;
  let element: HTMLElement | null = null;
  let timeout = -1;
  let dragSourceElement: Element | null = null;
  // Set when blocks are dropped in this editor, until the drag ends.
  let pendingDrop:
    | { selection: ReturnType<typeof readDragSelection>; touch: boolean }
    | undefined;
  let focusTimeout: ReturnType<typeof setTimeout> | undefined;

  const config = {
    width: options.dropCursor?.width ?? 5,
    color: options.dropCursor?.color ?? "#ddeeff",
    exclude: options.dropCursor?.exclude ?? DRAG_EXCLUSION_CLASSNAME,
    hooks: options.dropCursor?.hooks,
  } as const;

  // Helper functions
  const setDropInto = (into: DropInto | undefined) => {
    const view = editor.prosemirrorView;
    const current = dropIntoKey.getState(view.state);
    if (current?.blockId === into?.blockId && current?.pos === into?.pos) {
      return;
    }
    view.dispatch(view.state.tr.setMeta(dropIntoKey, { into }));
  };

  const setCursor = (pos: DropCursorPosition | null) => {
    if (
      pos?.pos === cursorPos?.pos &&
      pos?.orientation === cursorPos?.orientation
    ) {
      return;
    }
    cursorPos = pos;

    if (pos == null) {
      setDropInto(undefined);
      if (element && element.parentNode) {
        element.parentNode.removeChild(element);
      }
      element = null;
    } else {
      updateOverlay();
    }
  };

  const updateOverlay = () => {
    if (!cursorPos) {
      return;
    }

    const view = editor.prosemirrorView;
    const editorDOM = view.dom;
    const editorRect = editorDOM.getBoundingClientRect();
    const scaleX = editorRect.width / editorDOM.offsetWidth;
    const scaleY = editorRect.height / editorDOM.offsetHeight;

    const blockRect = getBlockDropRect(
      view,
      cursorPos,
      config.width,
      scaleX,
      scaleY,
    );
    const rect =
      blockRect ?? getInlineDropRect(view, cursorPos, config.width, scaleX);

    const parent = view.dom.offsetParent as HTMLElement;
    if (!element) {
      element = parent.appendChild(document.createElement("div"));
      element.style.cssText =
        "position: absolute; z-index: 50; pointer-events: none;";
      if (config.color) {
        element.style.backgroundColor = config.color;
      }
    }

    applyOrientationClasses(element, cursorPos.orientation);

    const { parentLeft, parentTop } = getParentOffsets(parent);

    element.style.left = (rect.left - parentLeft) / scaleX + "px";
    element.style.top = (rect.top - parentTop) / scaleY + "px";
    element.style.width = (rect.right - rect.left) / scaleX + "px";
    element.style.height = (rect.bottom - rect.top) / scaleY + "px";
  };

  const scheduleRemoval = (ms: number) => {
    clearTimeout(timeout);
    timeout = window.setTimeout(() => setCursor(null), ms);
  };

  // Event handlers
  const onDragStart = (event: Event) => {
    const e = event as DragEvent;
    dragSourceElement = e.target instanceof Element ? e.target : null;
    // A drop from another document ends the drag there, without a `dragend`
    // in this one.
    pendingDrop = undefined;
    clearTimeout(focusTimeout);
  };

  const onDragOver = (event: Event) => {
    const e = event as DragEvent;

    // Check if drag source has exclusion classname
    if (
      dragSourceElement &&
      hasExclusionClassname(dragSourceElement, config.exclude)
    ) {
      return;
    }

    // Check if drop target has exclusion classname
    if (
      e.target instanceof Element &&
      hasExclusionClassname(e.target, config.exclude)
    ) {
      return;
    }

    const view = editor.prosemirrorView;
    if (!view.editable) {
      return;
    }

    const pos = view.posAtCoords({
      left: e.clientX,
      top: e.clientY,
    });

    const node = pos && pos.inside >= 0 && view.state.doc.nodeAt(pos.inside);
    const disableDropCursor = node && (node.type.spec as any).disableDropCursor;
    const disabled =
      typeof disableDropCursor === "function"
        ? disableDropCursor(view, pos, e)
        : disableDropCursor;

    if (pos && !disabled) {
      let target = pos.pos;
      if (view.dragging && view.dragging.slice) {
        const point = dropPoint(view.state.doc, target, view.dragging.slice);
        if (point != null) {
          target = point;
        }
      }

      // Compute default position. A block dragged onto a block with
      // `meta.dropsIntoChildren` goes to the start of its children.
      const $pos = view.state.doc.resolve(target);
      const isBlock = !$pos.parent.inlineContent;
      const intoChildren = getDropIntoChildren(editor, view, {
        left: e.clientX,
        top: e.clientY,
      });
      const defaultPosition: DropCursorPosition = intoChildren
        ? { pos: intoChildren.pos, orientation: "block-horizontal" }
        : { pos: target, orientation: isBlock ? "block-horizontal" : "inline" };

      // Allow hook to override position
      let finalPosition = defaultPosition;
      if (config.hooks?.computeDropPosition) {
        const hookResult = config.hooks.computeDropPosition({
          editor,
          event: e,
          view,
          defaultPosition,
        });
        if (hookResult === null) {
          // Hook returned null - don't show cursor
          setCursor(null);
          return;
        }
        finalPosition = hookResult;
      }

      setCursor(finalPosition);
      // The drop goes into the block while the cursor shows the place of its
      // children. A hook may show another place instead (e.g. a new column).
      if (
        intoChildren &&
        finalPosition.pos === intoChildren.pos &&
        finalPosition.orientation === "block-horizontal"
      ) {
        const { block } = intoChildren.blockInfo;
        setDropInto({
          blockId: block.node.attrs.id,
          draggedBlocks: intoChildren.draggedBlocks,
          pos: block.beforePos,
        });
      } else {
        setDropInto(undefined);
      }
      scheduleRemoval(5000);
    }
  };

  const onDragLeave = (event: Event) => {
    const e = event as DragEvent;
    if (
      !isDOMNode(e.relatedTarget) ||
      !editor.prosemirrorView.dom.contains(e.relatedTarget)
    ) {
      setCursor(null);
    }
  };

  const onDrop = (event: Event) => {
    scheduleRemoval(20);
    // Only block drags carry `blocknote/html`, not text drags.
    const transfer = (event as DragEvent).dataTransfer;
    pendingDrop =
      editor.prosemirrorView.editable &&
      transfer?.types.includes("blocknote/html")
        ? {
            selection: readDragSelection(transfer),
            touch: transfer.getData("blocknote/touch-drag") === "true",
          }
        : undefined;
    // A drop from another document or shadow root has no local dragend.
    // Finish it after drop handlers run, unless dragend already did so.
    clearTimeout(focusTimeout);
    if (pendingDrop) {
      focusTimeout = setTimeout(onRootDragEnd, 0);
    }
  };

  const onDragEnd = () => {
    scheduleRemoval(20);
    dragSourceElement = null;
  };

  /**
   * Restores the selection category and appropriate focus after a block drop.
   * Listens on the root, as `dragend` fires on the drag source, e.g. the side
   * menu's handle, which is outside the editor.
   */
  function onRootDragEnd() {
    // Sources outside the editable DOM (handles and touch lifts) do not reach
    // its dragend listener. Cancellation must clear feedback even without drop.
    onDragEnd();
    clearTimeout(focusTimeout);
    const dropped = pendingDrop;
    pendingDrop = undefined;
    if (!dropped) {
      return;
    }
    const view = editor.prosemirrorView;
    // Firefox shows no text cursor after a drop until the editor is focused
    // again (#2128).
    view.dom.blur();
    // Focus is needed for undo (#3165), not a reason to change selection type.
    const selection = view.state.selection;
    view.dispatch(
      view.state.tr.setSelection(
        dropped.selection.restore(view.state.doc, selection),
      ),
    );
    // Focusing contenteditable opens the software keyboard even for a block
    // selection. A touch block drop is manipulation, not entry into text editing.
    if (dropped.selection.type !== "block" || !dropped.touch) {
      view.focus();
    }
  }

  // Drops the blocks where the cursor shows them: as the first children of
  // the block it goes into. Other drops are ProseMirror's.
  const dropIntoChildrenPlugin = new Plugin<DropInto | undefined>({
    key: dropIntoKey,
    state: {
      init: () => undefined,
      apply(tr, into) {
        const meta: { into: DropInto | undefined } | undefined =
          tr.getMeta(dropIntoKey);
        if (meta) {
          return meta.into;
        }
        if (!into) {
          return undefined;
        }
        // The block moves with edits made during the drag, e.g. by a
        // collaborator, and the drop no longer goes into it once it's gone.
        const { pos, deletedAfter } = tr.mapping.mapResult(into.pos, 1);
        return deletedAfter ? undefined : { ...into, pos };
      },
    },
    props: {
      // Highlights the block like a selected block. A decoration, as setting
      // the attribute on the block's element directly is a DOM change
      // ProseMirror reads back: it draws the block again, and the browser then
      // drops the drag without a `drop` event.
      decorations(state) {
        const into = dropIntoKey.getState(state);
        const node = into && state.doc.nodeAt(into.pos);
        if (!into || !node) {
          return DecorationSet.empty;
        }
        return DecorationSet.create(state.doc, [
          Decoration.node(into.pos, into.pos + node.nodeSize, {
            "data-drop-target": "true",
          }),
        ]);
      },
      handleDrop(view, _event, _slice, moved) {
        const into = dropIntoKey.getState(view.state);
        // The drop ends the drag, and with it the highlight.
        setDropInto(undefined);
        // The block may be gone since the last `dragover`, e.g. removed by a
        // collaborator. ProseMirror then drops the blocks as usual.
        if (!into || !editor.getBlock(into.blockId)) {
          return false;
        }
        const { blockId, draggedBlocks } = into;
        editor.transact(() => {
          if (moved) {
            // A drag from another editor leaves its blocks there.
            editor.removeBlocks(
              draggedBlocks.filter((block) => editor.getBlock(block.id)),
            );
          }
          // The dragged blocks never contain the target (see
          // `getDropIntoChildren`), so removing them keeps it.
          const target = editor.getBlock(blockId);
          if (!target) {
            throw new Error(
              "The drop target was removed with the dragged blocks",
            );
          }
          if (target.children.length > 0) {
            editor.insertBlocks(draggedBlocks, target.children[0], "before");
          } else {
            editor.updateBlock(target, { children: draggedBlocks });
          }
          // Mark the inserted block range after the content changes, in the
          // same undo operation. Drag completion restores the bookmark once;
          // restoring here too would lose descendant selections on completion.
          editor.transact((tr) => {
            const first = getNodeById(draggedBlocks[0].id, tr.doc)!;
            const last = getNodeById(draggedBlocks.at(-1).id, tr.doc)!;
            tr.setSelection(
              MultipleNodeSelection.create(
                tr.doc,
                first.posBeforeNode,
                last.posBeforeNode + last.node.nodeSize,
              ),
            );
          });
        });
        return true;
      },
    },
  });

  return {
    key: "dropCursor",
    prosemirrorPlugins: [dropIntoChildrenPlugin],
    mount({ signal, dom, root }) {
      // Track drag source at document level
      root.addEventListener("dragstart", onDragStart, {
        capture: true,
        signal,
      });
      root.addEventListener("dragend", onRootDragEnd, {
        capture: true,
        signal,
      });

      // Handle drag events on the editor
      dom.addEventListener("dragover", onDragOver, { signal });
      dom.addEventListener("dragleave", onDragLeave, { signal });
      dom.addEventListener("drop", onDrop, { signal });

      // Clean up on unmount
      signal.addEventListener("abort", () => {
        clearTimeout(timeout);
        clearTimeout(focusTimeout);
        setCursor(null);
      });
    },
  } as const;
});
