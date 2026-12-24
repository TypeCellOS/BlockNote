import type { Node } from "prosemirror-model";
import type { Transaction } from "prosemirror-state";
import { createExtension } from "../../editor/BlockNoteExtension.js";
import type { TableCellProps } from "../../schema/index.js";
import {
  getCellSelection,
  getMergeDirection,
  isCellSelectionAligned,
  mergeTableCells,
  setCellSelection,
  setCellTextAlignment,
  splitTableCell,
  type MergeTarget,
} from "./cellCommands.js";
import {
  canMoveRowsOrColumns,
  moveRowsOrColumns,
  type Move,
  type MoveSource,
} from "./moveRowsOrColumns.js";
import {
  getAxisExtent,
  getAxisRange,
  getAxisStrip,
  getCellOffsetsOverlappingRect,
  resolveTargetCell,
  resolveGrid,
  type Axis,
  type CellTarget,
  type RowOrColumnTarget,
} from "./grid.js";
import {
  type ColorAttribute,
  getHandleColors,
  setHandleColor,
} from "./handleColors.js";
import { getHeaderAtHandle, setHeaderAtHandle } from "./headers.js";
import {
  deleteRowsOrColumns,
  insertColumn,
  insertRow,
  removeBlock,
  resizeTableEdge,
} from "./structure.js";

type RowTarget = { id: string; rowIndex: number };
type ColorTarget = CellTarget & { axis: Axis | "cell" };
type Side = "before" | "after";

function resolveGridAtIndex(doc: Node, id: string, axis: Axis, index: number) {
  const grid = resolveGrid(doc, id);
  if (
    grid &&
    Number.isInteger(index) &&
    index >= 0 &&
    index < getAxisExtent(grid.map, axis)
  ) {
    return grid;
  }
  return undefined;
}

function insertAtIndex(
  tr: Transaction,
  id: string,
  axis: Axis,
  index: number,
  side: Side,
): boolean {
  const grid = resolveGridAtIndex(tr.doc, id, axis, index);
  if (!grid || (side !== "before" && side !== "after")) {
    return false;
  }
  const insert = axis === "row" ? insertRow : insertColumn;
  insert(tr, grid, index + (side === "after" ? 1 : 0));
  return true;
}

function deleteAtIndex(
  tr: Transaction,
  id: string,
  axis: Axis,
  index: number,
): boolean {
  const grid = resolveGridAtIndex(tr.doc, id, axis, index);
  if (!grid) {
    return false;
  }
  if (getAxisExtent(grid.map, axis) === 1) {
    removeBlock(tr, grid);
  } else {
    deleteRowsOrColumns(tr, grid, axis, index, index + 1);
  }
  return true;
}

/** Runs table operations against the current editor document. */
export const TableBehaviorExtension = createExtension(({ editor }) => ({
  key: "table-behavior",

  getCellSelection() {
    return editor.transact(getCellSelection);
  },

  /** Select a range specified by physical cells in the given table. */
  setCellSelection(input: MergeTarget): boolean {
    return editor.transact((tr) => setCellSelection(tr, input));
  },

  canSplitCell(input: CellTarget): boolean {
    return editor.transact(({ doc }) => {
      const cell = resolveTargetCell(doc, input);
      return (
        !!cell &&
        (cell.span.right - cell.span.left > 1 ||
          cell.span.bottom - cell.span.top > 1)
      );
    });
  },

  /** Split a physical cell in the given table, or the currently selected cell. */
  splitCell(input?: CellTarget): boolean {
    return editor.transact(splitTableCell(input));
  },

  getMergeDirection() {
    return editor.transact(getMergeDirection);
  },

  /** Merge a rectangle specified by physical cells, or the current cell selection. */
  mergeCells(input?: MergeTarget): boolean {
    return editor.transact(mergeTableCells(input));
  },

  /** Check a cell rectangle or a text selection within a simple table. */
  isCellSelectionAligned(textAlignment: TableCellProps["textAlignment"]) {
    return editor.transact(({ selection }) =>
      isCellSelectionAligned(selection, textAlignment),
    );
  },

  /** Update the selected cells without replacing their content or selection. */
  setCellSelectionTextAlignment(
    textAlignment: TableCellProps["textAlignment"],
  ): void {
    if (editor.isEditable) {
      editor.transact((tr) => setCellTextAlignment(tr, textAlignment));
    }
  },

  getHeaderAtHandle(input: RowOrColumnTarget) {
    return editor.transact(({ doc }) => {
      const cell = resolveTargetCell(doc, input);
      return cell
        ? getHeaderAtHandle(
            cell.grid,
            cell.span,
            input.axis,
            editor.settings.tables.headers,
          )
        : undefined;
    });
  },

  setHeaderAtHandle(input: RowOrColumnTarget & { enabled: boolean }): boolean {
    return editor.transact((tr) => {
      const cell = resolveTargetCell(tr.doc, input);
      return cell
        ? setHeaderAtHandle(
            tr,
            cell.grid,
            cell.span,
            input.axis,
            editor.settings.tables.headers,
            input.enabled,
          )
        : false;
    });
  },

  getHandleColors(input: ColorTarget) {
    return editor.transact(({ doc }) => {
      const cell = resolveTargetCell(doc, input);
      return cell
        ? getHandleColors(
            cell.grid,
            cell.span,
            input.axis,
            editor.settings.tables,
          )
        : undefined;
    });
  },

  setHandleColor(
    input: ColorTarget & {
      attribute: ColorAttribute;
      color: string;
    },
  ): boolean {
    return editor.transact((tr) => {
      const cell = resolveTargetCell(tr.doc, input);
      return cell
        ? setHandleColor(
            tr,
            cell.grid,
            cell.span,
            input.axis,
            editor.settings.tables,
            input.attribute,
            input.color,
          )
        : false;
    });
  },

  canReorderHandle(source: MoveSource): boolean {
    return editor.transact(({ doc }) => canMoveRowsOrColumns(doc, source));
  },

  moveRowsOrColumns(input: Move): boolean {
    return editor.transact((tr) => moveRowsOrColumns(tr, input));
  },

  /** Grow or shrink the logical trailing edge of the current table. */
  resizeTableEdge(blockId: string, axis: Axis, delta: number): boolean {
    if (!editor.isEditable || !Number.isSafeInteger(delta) || delta === 0) {
      return false;
    }
    return editor.transact((tr) => {
      const grid = resolveGrid(tr.doc, blockId);
      return grid ? resizeTableEdge(tr, grid, axis, delta) : false;
    });
  },

  /** Insert outside the target cell's full span. */
  insertAtHandle(input: RowOrColumnTarget & { side: Side }): void {
    if (!editor.isEditable) {
      return;
    }
    editor.transact((tr) => {
      const cell = resolveTargetCell(tr.doc, input);
      const { axis, side } = input;
      if (!cell || (side !== "before" && side !== "after")) {
        return;
      }
      const { grid, span } = cell;
      const { start, end } = getAxisRange(span, axis);
      const gap = side === "before" ? start : end;
      const insert = axis === "row" ? insertRow : insertColumn;
      insert(tr, grid, gap);
    });
  },

  /** Delete the target cell's full span, keeping at least one row and column. */
  deleteAtHandle(input: RowOrColumnTarget): boolean {
    if (!editor.isEditable) {
      return false;
    }
    return editor.transact((tr) => {
      const cell = resolveTargetCell(tr.doc, input);
      if (!cell) {
        return false;
      }
      const { grid, span } = cell;
      const { axis } = input;
      const { start, end } = getAxisRange(span, axis);
      if (end - start === getAxisExtent(grid.map, axis)) {
        return false;
      }
      deleteRowsOrColumns(tr, grid, axis, start, end);
      return true;
    });
  },

  /** Insert beside a zero-based logical row. Returns false if no row was inserted. */
  insertRow({ id, rowIndex, side }: RowTarget & { side: Side }): boolean {
    return editor.transact((tr) =>
      insertAtIndex(tr, id, "row", rowIndex, side),
    );
  },

  /** Delete a zero-based logical row (or the table if it was the last row). */
  deleteRow({ id, rowIndex }: RowTarget): boolean {
    return editor.transact((tr) => deleteAtIndex(tr, id, "row", rowIndex));
  },

  /** Insert beside a zero-based logical column. */
  insertColumn({
    id,
    columnIndex,
    side,
  }: {
    id: string;
    columnIndex: number;
    side: Side;
  }): void {
    editor.transact((tr) => {
      insertAtIndex(tr, id, "column", columnIndex, side);
    });
  },

  /** Delete a zero-based logical column, or remove the table if it was the last column. */
  deleteColumn({ id, columnIndex }: { id: string; columnIndex: number }): void {
    editor.transact((tr) => {
      deleteAtIndex(tr, id, "column", columnIndex);
    });
  },

  /** Set a zero-based logical column's width in pixels. */
  setColumnWidth({
    id,
    columnIndex,
    width,
  }: {
    id: string;
    columnIndex: number;
    width: number;
  }): void {
    editor.transact((tr) => {
      const target = resolveGridAtIndex(tr.doc, id, "column", columnIndex);
      if (!target || !Number.isFinite(width) || width <= 0) {
        return;
      }

      const { map, table, tableStart } = target;
      const strip = getAxisStrip(map, "column", columnIndex, columnIndex + 1);
      for (const pos of getCellOffsetsOverlappingRect(map, strip)) {
        const cell = table.nodeAt(pos)!;
        const colwidth: number[] | null = cell.attrs.colwidth;
        const colspan: number = cell.attrs.colspan;
        const slot = colspan === 1 ? 0 : columnIndex - map.colCount(pos);
        if (colwidth?.[slot] === width) {
          continue;
        }

        const widths = colwidth
          ? colwidth.slice()
          : Array<number>(colspan).fill(0);
        widths[slot] = width;
        tr.setNodeAttribute(tableStart + pos, "colwidth", widths);
      }
    });
  },
}));
