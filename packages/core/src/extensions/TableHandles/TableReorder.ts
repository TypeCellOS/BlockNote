import type { Node } from "prosemirror-model";
import { Plugin, PluginKey } from "prosemirror-state";
import { Decoration, DecorationSet, type EditorView } from "prosemirror-view";
import type { RelativeCellIndices } from "../../blocks/Table/grid.js";
import {
  getReorderDropTarget,
  getReorderSourceStrip,
  type MoveSource,
} from "../../blocks/Table/moveRowsOrColumns.js";
import { TableBehaviorExtension } from "../../blocks/Table/TableBehaviorExtension.js";
import {
  createExtension,
  createStore,
} from "../../editor/BlockNoteExtension.js";
import { setTableDragImage } from "./dragPreview.js";
import { findTableNode, getTableDOM } from "./tableDOM.js";

type DragPoint = Pick<DragEvent, "clientX" | "clientY">;

const decorationKey = new PluginKey("tableReorderDecorations");

export type TableDragHandle = {
  readonly source: Readonly<MoveSource>;
  /** Aborts when the drag ends, including after a successful drop. */
  readonly signal: AbortSignal;
  /** The current valid drop location, if any. */
  getHoveredLocation(): RelativeCellIndices | undefined;
  dragOver(location: DragPoint): void;
  /** Returns whether the move was applied or queued in an enclosing transaction. */
  drop(location: DragPoint): boolean;
  abort(this: void): void;
};

export type TableReorderState = {
  readonly blockId: string;
  readonly axis: MoveSource["axis"];
  /** The last cell under the pointer, or the source cell before entering another cell. */
  readonly anchorCell: Readonly<RelativeCellIndices>;
  readonly mousePos: number;
};

function getDragPoint(
  view: EditorView,
  body: HTMLTableSectionElement,
  point: DragPoint,
) {
  // Clamp to just inside the source table.
  const bounds = body.getBoundingClientRect();
  const x = Math.min(
    Math.max(point.clientX, bounds.left + 1),
    bounds.right - 1,
  );
  const y = Math.min(
    Math.max(point.clientY, bounds.top + 1),
    bounds.bottom - 1,
  );
  const cell = view.root
    .elementsFromPoint(x, y)
    .find(
      (element): element is HTMLTableCellElement =>
        (element.tagName === "TD" || element.tagName === "TH") &&
        element.parentElement?.parentElement === body,
    );
  const row = cell?.closest("tr");
  if (cell && row) {
    return { row: row.sectionRowIndex, col: cell.cellIndex, x, y };
  }
  return undefined;
}

export const TableReorderExtension = createExtension(({ editor }) => {
  const store = createStore<TableReorderState | undefined>(undefined);
  let active:
    | {
        handle: TableDragHandle;
        decorations(doc: Node): DecorationSet;
      }
    | undefined;
  let mountSignal: AbortSignal | undefined;

  /** Pass the dragstart event for native dragging, or a point for custom input. */
  function startDrag(
    origin: MoveSource,
    event: DragPoint & Partial<Pick<DragEvent, "dataTransfer">>,
  ): TableDragHandle | undefined {
    const mounted = mountSignal;
    const behavior = editor.getExtension(TableBehaviorExtension);
    if (
      !mounted ||
      mounted.aborted ||
      !editor.isEditable ||
      active ||
      !behavior
    ) {
      return;
    }
    const view = editor.prosemirrorView;
    const strip = editor.transact((tr) =>
      getReorderSourceStrip(tr.doc, origin),
    );
    const owned = getTableDOM(view, origin.id);
    if (
      !strip ||
      !owned?.body.rows[origin.source.row]?.cells[origin.source.col]
    ) {
      return;
    }

    const source = Object.freeze({
      ...origin,
      source: Object.freeze({ ...origin.source }),
    });
    const controller = new AbortController();
    const signal = controller.signal;
    const body = owned.body;
    const frame = owned.frame;
    const wrapper = owned.wrapper;
    const root = view.root;
    let hoveredCell: Readonly<RelativeCellIndices> | undefined;
    let dropping = false;

    function sourceIsAvailable() {
      return (
        !mounted?.aborted &&
        editor.isEditable &&
        frame.isConnected &&
        view.dom.contains(frame) &&
        wrapper?.parentElement === frame &&
        wrapper.contains(body)
      );
    }

    function canUseSource() {
      if (signal.aborted) {
        return false;
      }
      if (!sourceIsAvailable()) {
        controller.abort();
        return false;
      }
      return true;
    }

    const handle: TableDragHandle = {
      source,
      signal,
      getHoveredLocation() {
        if (!canUseSource() || !hoveredCell) {
          return undefined;
        }
        const destination = hoveredCell;
        return editor.transact((tr) =>
          getReorderDropTarget(tr.doc, { ...source, destination })
            ? { ...destination }
            : undefined,
        );
      },
      dragOver(location) {
        if (!canUseSource()) {
          return;
        }

        const point = getDragPoint(view, body, location);
        if (
          hoveredCell?.row !== point?.row ||
          hoveredCell?.col !== point?.col
        ) {
          hoveredCell = point
            ? Object.freeze({ row: point.row, col: point.col })
            : undefined;
          view.updateState(view.state);
        }

        // A miss clears the drop edge but leaves the floating handle in place.
        if (point && hoveredCell && !signal.aborted) {
          const mousePos = source.axis === "row" ? point.y : point.x;
          const previous = store.state;
          if (
            previous?.anchorCell !== hoveredCell ||
            previous.mousePos !== mousePos
          ) {
            store.setState({
              blockId: source.id,
              axis: source.axis,
              anchorCell: hoveredCell,
              mousePos,
            });
          }
        }
      },
      drop(location) {
        if (!canUseSource()) {
          return false;
        }
        // A drop can reach a new cell without a preceding dragover there.
        const point = getDragPoint(view, body, location);
        // Consume before moving (#2691), but reserve the slot until the command
        // finishes: abort listeners and store subscribers can re-enter here.
        dropping = true;
        try {
          controller.abort();
          if (!point || !sourceIsAvailable()) {
            return false;
          }
          const before = view.state.doc;
          const moveTransaction = editor.transact((tr) => {
            // A synchronous abort listener may have edited the source.
            if (
              findTableNode(source.id, tr.doc)?.block.node.firstChild !==
              strip.grid.table
            ) {
              return;
            }
            const moved = behavior.moveRowsOrColumns({
              ...source,
              destination: { row: point.row, col: point.col },
            });
            return moved ? tr : undefined;
          });
          if (!moveTransaction) {
            return false;
          }
          // A standalone move may have been vetoed. A nested move is still
          // pending if editor.transact reuses the same transaction.
          return (
            view.state.doc !== before ||
            editor.transact((tr) => tr === moveTransaction)
          );
        } finally {
          active = undefined;
        }
      },
      abort: () => controller.abort(),
    };

    const unsubscribe = editor.onChange(() => {
      if (
        findTableNode(source.id, view.state.doc)?.block.node.firstChild !==
        strip.grid.table
      ) {
        controller.abort();
      }
    });

    const image = setTableDragImage(
      view,
      frame,
      body,
      strip.rect,
      Array.from(strip.offsets, (offset) => strip.grid.tableStart + offset),
      event,
    );
    // Attaching a custom element in the preview can synchronously edit the table.
    if (!canUseSource()) {
      unsubscribe();
      image?.remove();
      return;
    }
    signal.addEventListener(
      "abort",
      () => {
        unsubscribe();
        image?.remove();
        if (!mounted.aborted) {
          // Decorations are view state; clearing them should not require an edit.
          view.updateState(view.state);
        }
        if (!dropping) {
          active = undefined;
        }
        store.setState(undefined);
      },
      { once: true },
    );

    if (event.dataTransfer) {
      // ShadowRoot's event map does not include native drag events.
      root.addEventListener(
        "dragover",
        (event) => {
          const dragEvent = event as DragEvent;
          dragEvent.preventDefault();
          if (dragEvent.dataTransfer) {
            dragEvent.dataTransfer.dropEffect = "move";
          }
          for (const cursor of root.querySelectorAll<HTMLElement>(
            ".prosemirror-dropcursor-block, .prosemirror-dropcursor-inline",
          )) {
            cursor.style.visibility = "hidden";
          }
          handle.dragOver(dragEvent);
        },
        { signal },
      );
      root.addEventListener(
        "drop",
        (event) => {
          event.preventDefault();
          handle.drop(event as DragEvent);
        },
        { signal },
      );
      body.ownerDocument.addEventListener("dragend", handle.abort, {
        capture: true,
        signal,
      });
    }

    active = {
      handle,
      decorations(doc) {
        const table = findTableNode(source.id, doc);
        if (
          signal.aborted ||
          !table ||
          table.block.node.firstChild !== strip.grid.table
        ) {
          return DecorationSet.empty;
        }
        const tableStart = table.pos + 1;
        const decorations: Decoration[] = [];
        function markCells(
          offsets: ReadonlySet<number>,
          attrs: Record<string, string>,
        ) {
          for (const offset of offsets) {
            const pos = tableStart + offset;
            const cell = doc.nodeAt(pos);
            if (cell) {
              decorations.push(
                Decoration.node(pos, pos + cell.nodeSize, attrs),
              );
            }
          }
        }
        markCells(strip.offsets, { class: "bn-table-drag-source" });
        const target = hoveredCell
          ? getReorderDropTarget(doc, { ...source, destination: hoveredCell })
          : undefined;
        if (target) {
          markCells(target.offsets, {
            class: "bn-table-drop-cursor",
            "data-drop-edge": `${source.axis}-${target.after ? "after" : "before"}`,
          });
        }
        return DecorationSet.create(doc, decorations);
      },
    };
    view.updateState(view.state);
    if (signal.aborted) {
      return;
    }
    store.setState({
      blockId: source.id,
      axis: source.axis,
      anchorCell: source.source,
      mousePos: source.axis === "row" ? event.clientY : event.clientX,
    });
    return handle;
  }

  return {
    key: "tableReorder",
    store,
    startDrag,
    prosemirrorPlugins: [
      new Plugin({
        key: decorationKey,
        props: {
          decorations(state) {
            return active?.decorations(state.doc) ?? DecorationSet.empty;
          },
        },
      }),
    ],
    mount({ signal }) {
      mountSignal = signal;
      const unsubscribe = editor.onEditableChange((editable) => {
        if (!editable) {
          active?.handle.abort();
        }
      });
      return () => {
        unsubscribe();
        active?.handle.abort();
      };
    },
  };
});
