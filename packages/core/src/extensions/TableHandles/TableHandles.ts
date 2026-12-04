import type { Node } from "prosemirror-model";
import { EditorState, Plugin, PluginKey, PluginView } from "prosemirror-state";
import {
  CellSelection,
  findTable,
  mergeCells,
  setCellAttr,
  splitCell,
  TableMap,
} from "prosemirror-tables";
import { Decoration, DecorationSet, EditorView } from "prosemirror-view";
import {
  RelativeCellIndices,
  addRowsOrColumns,
  areInSameColumn,
  cropEmptyRowsOrColumns,
  getCellsAtColumnHandle,
  getCellsAtRowHandle,
} from "../../api/blockManipulation/tables/tables.js";
import { nodeToBlock } from "../../api/nodeConversions/nodeToBlock.js";
import { getNodeById } from "../../api/nodeUtil.js";
import type { blockTable } from "../../blocks/block-table.js";
import {
  isTableCellNode,
  isTableCellSelection,
} from "../../blocks/defaultBlockTypeGuards.js";
import { DefaultBlockSchema } from "../../blocks/defaultBlocks.js";
import {
  type Axis,
  getCellSpan,
  resolveGrid,
} from "../../blocks/Table/grid.js";
import {
  getReorderDropTarget,
  type MoveSource,
} from "../../blocks/Table/moveRowsOrColumns.js";
import { TableBehaviorExtension } from "../../blocks/Table/TableBehaviorExtension.js";
import type { BlockNoteEditor } from "../../editor/BlockNoteEditor.js";
import {
  createExtension,
  createStore,
} from "../../editor/BlockNoteExtension.js";
import {
  BlockFromConfigNoChildren,
  InlineContentSchema,
  StyleSchema,
  TableCellProps,
} from "../../schema/index.js";
import { isDOMElement, isDOMHTMLElement } from "../../util/browser.js";
import { getBlockFromElement } from "../blockDOM.js";

let dragImageElement: HTMLElement | undefined;

type TableHandlesSchema = {
  table: DefaultBlockSchema["table"];
  blockTable: typeof blockTable.config;
};

function findTableNode(id: string, doc: Node) {
  const block = getNodeById(id, doc);
  const type = block?.node.firstChild?.type.name;
  if (block && (type === "table" || type === "blockTable")) {
    return { block, type, pos: block.posBeforeNode + 1 };
  }
  return undefined;
}

function readTableBlock(id: string, doc: Node) {
  const table = findTableNode(id, doc);
  return (
    table &&
    nodeToBlock<TableHandlesSchema, InlineContentSchema, StyleSchema>(
      table.block.node,
      doc,
    )
  );
}

// TODO consider switching this to jotai, it is a bit messy and noisy
export type TableHandlesState = {
  show: boolean;
  showAddOrRemoveRowsButton: boolean;
  showAddOrRemoveColumnsButton: boolean;
  referencePosCell: DOMRect | undefined;
  referencePosTable: DOMRect;

  blockId: string;
  colIndex: number | undefined;
  rowIndex: number | undefined;

  draggingState:
    | {
        draggedCellOrientation: "row" | "col";
        originalIndex: number;
        originalCell: RelativeCellIndices;
        mousePos: number;
      }
    | undefined;

  widgetContainer: HTMLElement | undefined;
};

function setHiddenDragImage(rootEl: Document | ShadowRoot) {
  if (dragImageElement) {
    return;
  }

  dragImageElement = document.createElement("div");
  dragImageElement.innerHTML = "_";
  dragImageElement.style.opacity = "0";
  dragImageElement.style.height = "1px";
  dragImageElement.style.width = "1px";
  if (rootEl instanceof Document) {
    rootEl.body.appendChild(dragImageElement);
  } else {
    rootEl.appendChild(dragImageElement);
  }
}

function unsetHiddenDragImage(rootEl: Document | ShadowRoot) {
  if (dragImageElement) {
    if (rootEl instanceof Document) {
      rootEl.body.removeChild(dragImageElement);
    } else {
      rootEl.removeChild(dragImageElement);
    }
    dragImageElement = undefined;
  }
}

function isInBlockTable(state: EditorState) {
  const { selection } = state;
  const $pos = isTableCellSelection(selection)
    ? selection.$anchorCell
    : selection.$head;
  return findTable($pos)?.node.type.name === "blockTable";
}

// Hides elements in the DOMwith the provided class names.
function hideElements(selector: string, rootEl: Document | ShadowRoot) {
  const elementsToHide = rootEl.querySelectorAll(selector);

  for (let i = 0; i < elementsToHide.length; i++) {
    (elementsToHide[i] as HTMLElement).style.visibility = "hidden";
  }
}

export class TableHandlesView implements PluginView {
  public state?: TableHandlesState;
  public emitUpdate: () => void;

  public tableElement: HTMLElement | undefined;

  public menuFrozen = false;

  private hoverPin?: {
    body: HTMLTableSectionElement;
    controller: AbortController;
  };

  get handlesFrozen() {
    return this.menuFrozen || this.hoverPin !== undefined;
  }

  startEdgeResize(axis: Axis) {
    const target = this.getEdgeTarget(axis);
    const behavior = this.editor.getExtension(TableBehaviorExtension);
    if (this.handlesFrozen || !target || !behavior) {
      return;
    }
    const controller = new AbortController();
    this.hoverPin = { body: target.body, controller };
    controller.signal.addEventListener(
      "abort",
      () => {
        this.hoverPin = undefined;
      },
      { once: true },
    );
    return {
      ...target,
      controller,
      // Use ordinary edits so ProseMirror and Yjs can apply their own undo
      // grouping rules to the live updates.
      resize: (delta: number) =>
        !controller.signal.aborted &&
        behavior.resizeTableEdge(target.id, axis, delta),
    };
  }

  public mouseState: "up" | "down" | "selecting" = "up";

  public prevWasEditable: boolean | null = null;

  // Physical source coordinates remain valid if the table shifts in the
  // document, but a change to the table itself cancels the move.
  private reorder:
    | {
        origin: MoveSource;
        table: Node;
        preview: RelativeCellIndices | undefined;
      }
    | undefined;

  constructor(
    private readonly editor: BlockNoteEditor<
      TableHandlesSchema,
      InlineContentSchema,
      StyleSchema
    >,
    private readonly pmView: EditorView,
    emitUpdate: (state: TableHandlesState | undefined) => void,
  ) {
    this.emitUpdate = () => {
      emitUpdate(this.state);
    };

    pmView.dom.addEventListener("mousemove", this.mouseMoveHandler);
    pmView.dom.addEventListener("mousedown", this.viewMousedownHandler);
    window.addEventListener("mouseup", this.mouseUpHandler);

    pmView.root.addEventListener(
      "dragover",
      this.dragOverHandler as EventListener,
    );
    pmView.root.addEventListener(
      "drop",
      this.dropHandler as unknown as EventListener,
    );
  }

  viewMousedownHandler = () => {
    this.mouseState = "down";
  };

  // Hides the handles if they're currently shown. Used whenever the mouse moves
  // somewhere that shouldn't have table handles attached to it.
  hideHandles = () => {
    this.hoverPin?.controller.abort();
    if (this.state?.show) {
      this.state.show = false;
      this.state.showAddOrRemoveRowsButton = false;
      this.state.showAddOrRemoveColumnsButton = false;
      this.emitUpdate();
    }
  };

  mouseUpHandler = (event: MouseEvent) => {
    this.mouseState = "up";
    this.mouseMoveHandler(event);
  };

  getEdgeTarget(axis: Axis) {
    const state = this.state;
    if (
      !this.editor.isEditable ||
      !state?.show ||
      !(axis === "row"
        ? state.showAddOrRemoveRowsButton
        : state.showAddOrRemoveColumnsButton)
    ) {
      return;
    }
    const table = this.getTableDOM(state.blockId);
    return table && { id: state.blockId, body: table.body };
  }

  private getTableDOM(id: string) {
    const table = findTableNode(id, this.pmView.state.doc);
    if (!table) {
      return undefined;
    }

    // Resolve the table node view and its direct DOM: rich cells can contain
    // custom blocks that render their own tables.
    const frame = this.pmView.nodeDOM(table.pos);
    if (!isDOMHTMLElement(frame) || !frame.isConnected) {
      return undefined;
    }
    const wrapper = frame.querySelector(":scope > .tableWrapper");
    const body = wrapper?.querySelector<HTMLTableSectionElement>(
      ":scope > .tableWrapper-inner > table > tbody",
    );
    const widgetContainer = wrapper?.querySelector<HTMLElement>(
      ":scope > .table-widgets-container",
    );
    if (!body || !widgetContainer) {
      return undefined;
    }
    return { frame, wrapper, body, widgetContainer, ...table };
  }

  mouseMoveHandler = (event: MouseEvent) => {
    if (!this.editor.isEditable) {
      this.hideHandles();
      return;
    }

    if (this.handlesFrozen) {
      return;
    }

    if (this.mouseState === "selecting") {
      return;
    }

    if (
      !isDOMElement(event.target) ||
      !this.pmView.dom.contains(event.target)
    ) {
      return;
    }

    if (event.target.closest(".bn-editor") !== this.pmView.dom) {
      this.hideHandles();
      return;
    }

    const target = event.target.closest<HTMLTableCellElement | HTMLDivElement>(
      "td, th, .tableWrapper",
    );
    const cell = target && "cellIndex" in target ? target : undefined;
    const wrapper = target?.closest(".tableWrapper");
    const blockEl = wrapper && getBlockFromElement(wrapper, this.pmView);
    const owned = blockEl && this.getTableDOM(blockEl.id);
    if (
      !blockEl ||
      !owned ||
      wrapper !== owned.wrapper ||
      (cell && cell.parentElement?.parentElement !== owned.body)
    ) {
      this.hideHandles();
      return;
    }

    if (cell && this.mouseState === "down" && !this.state?.draggingState) {
      // hide draghandles when selecting text as they could be in the way of the user
      this.mouseState = "selecting";

      this.hideHandles();
      return;
    }

    const rowIndex = cell?.closest("tr")?.sectionRowIndex;
    const colIndex = cell?.cellIndex;
    const sameTable =
      this.state?.blockId === blockEl.id && this.tableElement === owned.frame;
    if (
      cell &&
      sameTable &&
      this.state?.show &&
      this.state.rowIndex === rowIndex &&
      this.state.colIndex === colIndex
    ) {
      return;
    }

    const { body, widgetContainer } = owned;
    const tableRect = body.getBoundingClientRect();
    this.tableElement = owned.frame;

    if (!cell) {
      // Show the extend buttons just beyond the table's inline end or bottom.
      // (this is a bit hacky. It would probably be cleaner to render the extend buttons in the Table NodeView instead)
      const belowTable =
        event.clientY >= tableRect.bottom - 1 && // -1 to account for fractions of pixels in "bottom"
        event.clientY < tableRect.bottom + 20;
      const rtl = getComputedStyle(body).direction === "rtl";
      const beyondInlineEnd = rtl
        ? event.clientX < tableRect.left
        : event.clientX > tableRect.right;
      const nearInlineEnd = rtl
        ? event.clientX <= tableRect.left + 1 &&
          event.clientX > tableRect.left - 20
        : event.clientX >= tableRect.right - 1 &&
          event.clientX < tableRect.right + 20;

      const hideHandles =
        // always hide handles when the actively hovered table changed
        !sameTable ||
        // make sure we don't hide existing handles (keep col / row index) when
        // we're hovering just above or beyond the inline end of a table
        beyondInlineEnd ||
        event.clientY > tableRect.bottom;

      this.state = {
        ...this.state!,
        show: true,
        showAddOrRemoveRowsButton: belowTable,
        showAddOrRemoveColumnsButton: nearInlineEnd,
        referencePosTable: tableRect,
        blockId: blockEl.id,
        widgetContainer,
        colIndex: hideHandles ? undefined : this.state?.colIndex,
        rowIndex: hideHandles ? undefined : this.state?.rowIndex,
        referencePosCell: hideHandles
          ? undefined
          : this.state?.referencePosCell,
      };
    } else {
      const doc = this.pmView.state.doc;
      const grid = resolveGrid(doc, blockEl.id);
      const span =
        grid &&
        rowIndex !== undefined &&
        colIndex !== undefined &&
        getCellSpan(doc, grid, { row: rowIndex, col: colIndex });
      this.state = {
        show: true,
        showAddOrRemoveColumnsButton:
          !!grid && !!span && span.right === grid.map.width,
        showAddOrRemoveRowsButton:
          !!grid && !!span && span.bottom === grid.map.height,
        referencePosTable: tableRect,

        blockId: blockEl.id,
        draggingState: undefined,
        referencePosCell: cell.getBoundingClientRect(),
        colIndex,
        rowIndex,

        widgetContainer,
      };
    }
    this.emitUpdate();

    return false;
  };

  getDragPoint(event: DragEvent) {
    if (!this.state) {
      return;
    }
    const table = this.getTableDOM(this.state.blockId);
    if (!table) {
      return;
    }

    // The mouse cursor coordinates, bounded to the table's bounding box. The
    // bounding box is shrunk by 1px on each side to ensure that the bounded
    // coordinates are always inside a table cell.
    const boundedMouseCoords = {
      left: Math.min(
        Math.max(event.clientX, this.state.referencePosTable.left + 1),
        this.state.referencePosTable.right - 1,
      ),
      top: Math.min(
        Math.max(event.clientY, this.state.referencePosTable.top + 1),
        this.state.referencePosTable.bottom - 1,
      ),
    };

    // Gets the table cell element that the bounded mouse cursor coordinates lie
    // in.
    const tableCellElement = this.pmView.root
      .elementsFromPoint(boundedMouseCoords.left, boundedMouseCoords.top)
      .find(
        (element): element is HTMLTableCellElement =>
          (element.tagName === "TD" || element.tagName === "TH") &&
          element.parentElement?.parentElement === table.body,
      );
    const row = tableCellElement?.closest("tr");
    if (!tableCellElement || !row) {
      return;
    }

    return {
      cell: tableCellElement,
      row: row.sectionRowIndex,
      col: tableCellElement.cellIndex,
      x: boundedMouseCoords.left,
      y: boundedMouseCoords.top,
    };
  }

  dragOverHandler = (event: DragEvent) => {
    const reorder = this.reorder;
    if (
      !this.pmView.editable ||
      !this.state?.draggingState ||
      !reorder ||
      !event.dataTransfer
    ) {
      return;
    }

    event.preventDefault();
    event.dataTransfer.dropEffect = "move";

    hideElements(
      ".prosemirror-dropcursor-block, .prosemirror-dropcursor-inline",
      this.pmView.root,
    );

    const point = this.getDragPoint(event);
    if (!point) {
      return;
    }
    const previewChanged =
      reorder.preview?.row !== point.row || reorder.preview.col !== point.col;
    if (previewChanged) {
      reorder.preview = { row: point.row, col: point.col };
    }

    // Checks if either the hovered cell has changed and updates the row and
    // column index. Also updates the reference DOMRect.
    const cellChanged =
      this.state.rowIndex !== point.row || this.state.colIndex !== point.col;
    if (cellChanged) {
      this.state.rowIndex = point.row;
      this.state.colIndex = point.col;

      this.state.referencePosCell = point.cell.getBoundingClientRect();
    }

    // Checks if the mouse cursor position along the axis that the user is
    // dragging on has changed and updates it.
    const mousePos = reorder.origin.axis === "row" ? point.y : point.x;
    if (cellChanged || this.state.draggingState.mousePos !== mousePos) {
      this.state.draggingState.mousePos = mousePos;
      this.emitUpdate();
    }

    // Dispatches a dummy transaction to force a decorations update if
    // necessary.
    if (previewChanged) {
      this.editor.transact((tr) => tr.setMeta(tableHandlesPluginKey, true));
    }
  };

  dropHandler = (event: DragEvent) => {
    this.mouseState = "up";
    if (!this.state?.draggingState) {
      return false;
    }

    event.preventDefault();
    // A native drop can reach a new cell without a preceding dragover there.
    const point = this.getDragPoint(event);
    const move = point && this.getMove(this.pmView.state.doc, point);
    // Clear so a re-dispatched drop short-circuits above (issue #2691).
    this.clearReorder();
    const moved =
      move &&
      this.editor.getExtension(TableBehaviorExtension)?.moveRowsOrColumns(move);
    if (!moved) {
      this.editor.transact((tr) => tr.setMeta(tableHandlesPluginKey, null));
    }
    return !!moved;
  };

  startReorder(
    origin: MoveSource,
    mousePos: number,
    dataTransfer: DataTransfer,
  ): boolean {
    const table = findTableNode(origin.id, this.pmView.state.doc)?.block.node
      .firstChild;
    if (!this.state || !table) {
      return false;
    }
    const { axis, source } = origin;
    this.reorder = { origin, table, preview: undefined };
    this.state.draggingState = {
      draggedCellOrientation: axis === "row" ? "row" : "col",
      originalIndex: axis === "row" ? source.row : source.col,
      originalCell: { ...source },
      mousePos,
    };
    setHiddenDragImage(this.pmView.root);
    dataTransfer.setDragImage(dragImageElement!, 0, 0);
    dataTransfer.effectAllowed = "move";
    this.emitUpdate();
    return true;
  }

  clearReorder(): boolean {
    this.reorder = undefined;
    if (!this.state?.draggingState) {
      return false;
    }
    this.state.draggingState = undefined;
    this.emitUpdate();
    return true;
  }

  private getMove(doc: Node, { row, col }: RelativeCellIndices) {
    const reorder = this.reorder;
    if (
      !this.pmView.editable ||
      !this.state?.draggingState ||
      !reorder ||
      this.state.blockId !== reorder.origin.id ||
      findTableNode(reorder.origin.id, doc)?.block.node.firstChild !==
        reorder.table
    ) {
      return;
    }
    return { ...reorder.origin, destination: { row, col } };
  }

  getReorderPreview(doc: Node) {
    const preview = this.reorder?.preview;
    const move = preview && this.getMove(doc, preview);
    if (!move) {
      return;
    }
    const target = getReorderDropTarget(doc, move);
    return target && { ...target, axis: move.axis };
  }

  // Resolves the position just inside the hovered table, within `doc`. The
  // position is looked up by ID on each use rather than read from a cached one,
  // as anything changing before the table (a collaborator inserting a block
  // above it, say) shifts it: a stale position resolves into the wrong node, or
  // past the end of the document entirely.
  getTablePos(doc: Node): number | undefined {
    return this.state && findTableNode(this.state.blockId, doc)?.pos;
  }

  // Updates drag handles when the table is modified or removed.
  update() {
    if (!this.pmView.editable) {
      this.menuFrozen = false;
      this.hideHandles();
      return;
    }

    if (!this.state || !this.state.show) {
      return;
    }

    // Hide handles if the table or its mounted frame has been replaced.
    const owned = this.getTableDOM(this.state.blockId);
    if (!owned || owned.frame !== this.tableElement) {
      this.menuFrozen = false;
      this.hoverPin?.controller.abort();
      this.state = undefined;
      this.tableElement = undefined;
      this.emitUpdate();

      return;
    }
    this.state.widgetContainer = owned.widgetContainer;

    if (
      owned.type === "table" &&
      this.state.rowIndex !== undefined &&
      this.state.colIndex !== undefined
    ) {
      const { height: rowCount, width: colCount } = TableMap.get(
        owned.block.node.firstChild!,
      );
      // If rows or columns are deleted in the update, the hovered indices for
      // those may now be out of bounds. If this is the case, they are moved to
      // the new last row or column.
      if (this.state.rowIndex >= rowCount) {
        this.state.rowIndex = rowCount - 1;
      }
      if (this.state.colIndex >= colCount) {
        this.state.colIndex = colCount - 1;
      }
    }

    // Update bounding boxes.
    const { body } = owned;
    if (this.hoverPin && this.hoverPin.body !== body) {
      this.hoverPin.controller.abort();
    }
    if (
      this.state.rowIndex !== undefined &&
      this.state.colIndex !== undefined
    ) {
      const cell = body.rows[this.state.rowIndex]?.cells[this.state.colIndex];
      if (cell) {
        this.state.referencePosCell = cell.getBoundingClientRect();
      } else {
        this.menuFrozen = false;
        this.state.rowIndex = undefined;
        this.state.colIndex = undefined;
        this.state.referencePosCell = undefined;
        if (owned.type === "blockTable" && !this.hoverPin) {
          this.state.show = false;
        }
      }
    }
    this.state.referencePosTable = body.getBoundingClientRect();

    this.emitUpdate();
  }

  destroy() {
    this.hoverPin?.controller.abort();
    this.pmView.dom.removeEventListener("mousemove", this.mouseMoveHandler);
    window.removeEventListener("mouseup", this.mouseUpHandler);
    this.pmView.dom.removeEventListener("mousedown", this.viewMousedownHandler);
    this.pmView.root.removeEventListener(
      "dragover",
      this.dragOverHandler as EventListener,
    );
    this.pmView.root.removeEventListener(
      "drop",
      this.dropHandler as unknown as EventListener,
    );
  }
}

export const tableHandlesPluginKey = new PluginKey("TableHandlesPlugin");

export const TableHandlesExtension = createExtension(({ editor }) => {
  let view: TableHandlesView | undefined = undefined;

  const store = createStore<TableHandlesState | undefined>(undefined);

  function getHoveredTarget(axis: "row" | "column") {
    const state = view?.state;
    if (!editor.isEditable || !state?.show) {
      return;
    }
    const { blockId: id, rowIndex: row, colIndex: col } = state;
    if (row === undefined || col === undefined) {
      return;
    }
    return { id, axis, targetCell: { row, col } };
  }

  function getHandleTarget(index: number, axis: "row" | "column") {
    const target = getHoveredTarget(axis);
    return index === target?.targetCell[axis === "row" ? "row" : "col"]
      ? target
      : undefined;
  }

  function startReorder(
    axis: "row" | "column",
    mousePos: number,
    dataTransfer: DataTransfer | null,
  ) {
    const target = getHoveredTarget(axis);
    if (
      !dataTransfer ||
      !target ||
      !view ||
      !editor.getExtension(TableBehaviorExtension)?.canReorderHandle(target)
    ) {
      return false;
    }
    return view.startReorder(
      { id: target.id, axis, source: target.targetCell },
      mousePos,
      dataTransfer,
    );
  }

  return {
    key: "tableHandles",
    store,
    canReorderHoveredHandle(axis: "row" | "column"): boolean {
      const target = getHoveredTarget(axis);
      return (
        !!target &&
        (editor
          .getExtension(TableBehaviorExtension)
          ?.canReorderHandle(target) ??
          false)
      );
    },
    getEdgeTarget(axis: Axis) {
      return view?.getEdgeTarget(axis);
    },
    startEdgeResize(axis: Axis) {
      return view?.startEdgeResize(axis);
    },
    /** Read the hovered table block from the current document. */
    getHoveredTableBlock() {
      const id = view?.state?.blockId;
      return id === undefined
        ? undefined
        : editor.transact(({ doc }) => readTableBlock(id, doc));
    },
    prosemirrorPlugins: [
      new Plugin({
        key: tableHandlesPluginKey,
        view: (editorView) => {
          view = new TableHandlesView(editor, editorView, (state) => {
            store.setState(
              state
                ? {
                    ...state,
                    draggingState: state.draggingState
                      ? { ...state.draggingState }
                      : undefined,
                  }
                : undefined,
            );
          });
          return view;
        },
        // We use decorations to render the drop cursor when dragging a table row
        // or column. The decorations are updated in the `dragOverHandler` method.
        props: {
          decorations: (state) => {
            // ProseMirror computes decorations before the plugin view updates.
            const target = view?.getReorderPreview(state.doc);
            if (!target) {
              return;
            }
            return DecorationSet.create(
              state.doc,
              target.positions.map((pos) =>
                Decoration.widget(pos, () => {
                  const widget = document.createElement("div");
                  widget.className = "bn-table-drop-cursor";
                  // Center the even-sized indicator over the odd-sized border.
                  if (target.axis === "row") {
                    widget.style.left = "0";
                    widget.style.right = "0";
                    widget.style[target.after ? "bottom" : "top"] = target.after
                      ? "-2px"
                      : "-3px";
                    widget.style.height = "4px";
                  } else {
                    widget.style.top = "0";
                    widget.style.bottom = "0";
                    widget.style[
                      target.after ? "insetInlineEnd" : "insetInlineStart"
                    ] = target.after ? "-2px" : "-3px";
                    widget.style.width = "4px";
                  }
                  return widget;
                }),
              ),
            );
          },
        },
      }),
    ],

    /**
     * Callback that should be set on the `dragStart` event for whichever element
     * is used as the column drag handle.
     */
    colDragStart(event: {
      dataTransfer: DataTransfer | null;
      clientX: number;
    }): boolean {
      return startReorder("column", event.clientX, event.dataTransfer);
    },

    /**
     * Callback that should be set on the `dragStart` event for whichever element
     * is used as the row drag handle.
     */
    rowDragStart(event: {
      dataTransfer: DataTransfer | null;
      clientY: number;
    }): boolean {
      return startReorder("row", event.clientY, event.dataTransfer);
    },

    /**
     * Callback that should be set on the `dragEnd` event for both the element
     * used as the row drag handle, and the one used as the column drag handle.
     */
    dragEnd() {
      if (view?.clearReorder()) {
        editor.transact((tr) => tr.setMeta(tableHandlesPluginKey, null));
      }

      if (editor.headless) {
        return;
      }

      unsetHiddenDragImage(editor.prosemirrorView.root);
    },

    /**
     * Freezes the drag handles. When frozen, they will stay attached to the same
     * cell regardless of which cell is hovered by the mouse cursor.
     */
    freezeHandles() {
      view!.menuFrozen = true;
    },

    /**
     * Unfreezes the drag handles. When frozen, they will stay attached to the
     * same cell regardless of which cell is hovered by the mouse cursor.
     */
    unfreezeHandles() {
      view!.menuFrozen = false;
    },

    /**
     * Hides the table handles unless they are currently frozen (e.g. a
     * handle menu is open). Used to dismiss the handles on scroll without
     * interfering with open submenus.
     */
    hideHandlesIfNotFrozen() {
      if (!view!.handlesFrozen) {
        view!.hideHandles();
      }
    },

    getCellsAtRowHandle(
      block: BlockFromConfigNoChildren<DefaultBlockSchema["table"], any, any>,
      relativeRowIndex: RelativeCellIndices["row"],
    ) {
      return getCellsAtRowHandle(block, relativeRowIndex);
    },

    /**
     * Get all the cells in a column of the table block.
     */
    getCellsAtColumnHandle(
      block: BlockFromConfigNoChildren<DefaultBlockSchema["table"], any, any>,
      relativeColumnIndex: RelativeCellIndices["col"],
    ) {
      return getCellsAtColumnHandle(block, relativeColumnIndex);
    },

    /**
     * Sets the selection to the given cell or a range of cells.
     * @returns The new state after the selection has been set.
     */
    setCellSelection(
      this: void,
      state: EditorState,
      relativeStartCell: RelativeCellIndices,
      relativeEndCell: RelativeCellIndices = relativeStartCell,
    ) {
      if (!view) {
        throw new Error("Table handles view not initialized");
      }

      // Resolved against `state`, which may be several transactions ahead of
      // the mouse move that attached the handles (a menu can stay open across
      // edits from elsewhere, e.g. a collaborator).
      const tablePos = view.getTablePos(state.doc);

      if (tablePos === undefined) {
        throw new Error(
          "Attempted to select table cells, but the hovered table is no longer in the document.",
        );
      }

      const tableResolvedPos = state.doc.resolve(tablePos + 1);
      const startRowResolvedPos = state.doc.resolve(
        tableResolvedPos.posAtIndex(relativeStartCell.row) + 1,
      );
      const startCellResolvedPos = state.doc.resolve(
        // No need for +1, since CellSelection expects the position before the cell
        startRowResolvedPos.posAtIndex(relativeStartCell.col),
      );
      const endRowResolvedPos = state.doc.resolve(
        tableResolvedPos.posAtIndex(relativeEndCell.row) + 1,
      );
      const endCellResolvedPos = state.doc.resolve(
        // No need for +1, since CellSelection expects the position before the cell
        endRowResolvedPos.posAtIndex(relativeEndCell.col),
      );

      // Begin a new transaction to set the selection
      const tr = state.tr;

      // Set the selection to the given cell or a range of cells
      tr.setSelection(
        new CellSelection(startCellResolvedPos, endCellResolvedPos),
      );

      // Quickly apply the transaction to get the new state to update the selection before splitting the cell
      return state.apply(tr);
    },

    /**
     * Adds a row or column beside the hovered handle.
     */
    addRowOrColumn(
      index: RelativeCellIndices["row"],
      direction:
        | { orientation: "row"; side: "above" | "below" }
        | { orientation: "column"; side: "left" | "right" },
    ) {
      const target = getHandleTarget(index, direction.orientation);
      if (!target) {
        return;
      }

      // Public sides are physical; the behavior API uses document order.
      const table = view?.tableElement?.querySelector(
        ":scope > .tableWrapper > .tableWrapper-inner > table",
      );
      const rtl = !!table && getComputedStyle(table).direction === "rtl";
      const before =
        direction.orientation === "row"
          ? direction.side === "above"
          : (direction.side === "left") !== rtl;
      editor.getExtension(TableBehaviorExtension)?.insertAtHandle({
        ...target,
        side: before ? "before" : "after",
      });
    },

    /**
     * Removes the span targeted by the hovered handle.
     */
    removeRowOrColumn(
      index: RelativeCellIndices["row"],
      direction: "row" | "column",
    ) {
      const target = getHandleTarget(index, direction);
      if (!target) {
        return false;
      }
      return (
        editor.getExtension(TableBehaviorExtension)?.deleteAtHandle(target) ??
        false
      );
    },

    /**
     * Merges the cells in the table block.
     */
    mergeCells(cellsToMerge?: {
      relativeStartCell: RelativeCellIndices;
      relativeEndCell: RelativeCellIndices;
    }) {
      return editor.exec((beforeState, dispatch) => {
        if (
          cellsToMerge
            ? this.getHoveredTableBlock()?.type === "blockTable"
            : isInBlockTable(beforeState)
        ) {
          return false;
        }

        const state = cellsToMerge
          ? this.setCellSelection(
              beforeState,
              cellsToMerge.relativeStartCell,
              cellsToMerge.relativeEndCell,
            )
          : beforeState;

        return mergeCells(state, dispatch);
      });
    },

    /**
     * Splits the cell in the table block.
     * If no cell is provided, the current cell selected will be split.
     */
    splitCell(relativeCellToSplit?: RelativeCellIndices) {
      return editor.exec((beforeState, dispatch) => {
        if (
          relativeCellToSplit
            ? this.getHoveredTableBlock()?.type === "blockTable"
            : isInBlockTable(beforeState)
        ) {
          return false;
        }

        const state = relativeCellToSplit
          ? this.setCellSelection(beforeState, relativeCellToSplit)
          : beforeState;

        return splitCell(state, dispatch);
      });
    },

    /** Updates alignment without replacing the table or moving the selection. */
    setCellTextAlignment(textAlignment: TableCellProps["textAlignment"]) {
      if (isInBlockTable(editor.prosemirrorState)) {
        return false;
      }

      if (isTableCellSelection(editor.prosemirrorState.selection)) {
        // setCellAttr skips the whole selection when its anchor already matches.
        // A mixed selection still needs its other cells updated.
        editor.transact((tr) => {
          if (isTableCellSelection(tr.selection)) {
            tr.selection.forEachCell((_cell, pos) => {
              tr.setNodeAttribute(pos, "textAlignment", textAlignment);
            });
          }
        });
        return true;
      }
      return editor.exec(setCellAttr("textAlignment", textAlignment));
    },

    /**
     * Gets the start and end cells of the current cell selection.
     * @returns The start and end cells of the current cell selection.
     */
    getCellSelection():
      | undefined
      | {
          from: RelativeCellIndices;
          to: RelativeCellIndices;
          /**
           * All of the cells that are within the selected range.
           */
          cells: RelativeCellIndices[];
        } {
      // Based on the current selection, find the table cells that are within the selected range

      return editor.transact((tr) => {
        const selection = tr.selection;

        let $fromCell = selection.$from;
        let $toCell = selection.$to;
        if (isTableCellSelection(selection)) {
          // When the selection is a table cell selection, we can find the
          // from and to cells by iterating over the ranges in the selection
          const { ranges } = selection;
          ranges.forEach((range) => {
            $fromCell = range.$from.min($fromCell ?? range.$from);
            $toCell = range.$to.max($toCell ?? range.$to);
          });
        } else {
          // When the selection is a normal text selection
          // Assumes we are within a tableParagraph
          // And find the from and to cells by resolving the positions
          const fromCellPos =
            selection.$from.pos - selection.$from.parentOffset - 1;
          const toCellPos = selection.$to.pos - selection.$to.parentOffset - 1;

          // Opt-out when the selection is not pointing into cells. This happens when the selection
          // is at the start of the table's `blockContainer` node and therefore just before the
          // actual `table` node.
          if (fromCellPos < 0 || toCellPos < 0) {
            return undefined;
          }

          $fromCell = tr.doc.resolve(fromCellPos);
          $toCell = tr.doc.resolve(toCellPos);

          // Opt-out when the selection is not actually pointing into table
          // cells (e.g. a gap cursor next to a nested block).
          if (
            !isTableCellNode($fromCell.parent) ||
            !isTableCellNode($toCell.parent)
          ) {
            return undefined;
          }
        }

        // Find the row and table that the from and to cells are in
        const $fromRow = tr.doc.resolve(
          $fromCell.pos - $fromCell.parentOffset - 1,
        );
        const $toRow = tr.doc.resolve($toCell.pos - $toCell.parentOffset - 1);

        // Find the table
        const $table = tr.doc.resolve($fromRow.pos - $fromRow.parentOffset - 1);

        // Find the column and row indices of the from and to cells
        const fromColIndex = $fromCell.index($fromRow.depth);
        const fromRowIndex = $fromRow.index($table.depth);
        const toColIndex = $toCell.index($toRow.depth);
        const toRowIndex = $toRow.index($table.depth);

        const cells: RelativeCellIndices[] = [];
        for (let row = fromRowIndex; row <= toRowIndex; row++) {
          for (let col = fromColIndex; col <= toColIndex; col++) {
            cells.push({ row, col });
          }
        }

        return {
          from: {
            row: fromRowIndex,
            col: fromColIndex,
          },
          to: {
            row: toRowIndex,
            col: toColIndex,
          },
          cells,
        };
      });
    },

    /**
     * Gets the direction of the merge based on the current cell selection.
     *
     * Returns undefined when there is no cell selection, or the selection is not within a table.
     */
    getMergeDirection(
      block:
        | BlockFromConfigNoChildren<DefaultBlockSchema["table"], any, any>
        | undefined,
    ) {
      return editor.transact((tr) => {
        const isSelectingTableCells = isTableCellSelection(tr.selection)
          ? tr.selection
          : undefined;

        if (
          !isSelectingTableCells ||
          !block ||
          // Only offer the merge button if there is more than one cell selected.
          isSelectingTableCells.ranges.length <= 1
        ) {
          return undefined;
        }

        const cellSelection = this.getCellSelection();

        if (!cellSelection) {
          return undefined;
        }

        if (areInSameColumn(cellSelection.from, cellSelection.to, block)) {
          return "vertical";
        }

        return "horizontal";
      });
    },

    cropEmptyRowsOrColumns(
      block: BlockFromConfigNoChildren<DefaultBlockSchema["table"], any, any>,
      removeEmpty: "columns" | "rows",
    ) {
      return cropEmptyRowsOrColumns(block, removeEmpty);
    },

    addRowsOrColumns(
      block: BlockFromConfigNoChildren<DefaultBlockSchema["table"], any, any>,
      addType: "columns" | "rows",
      numToAdd: number,
    ) {
      return addRowsOrColumns(block, addType, numToAdd);
    },
  } as const;
});
