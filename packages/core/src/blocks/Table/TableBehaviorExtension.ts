import { createExtension } from "../../editor/BlockNoteExtension.js";
import type { TableCellProps } from "../../schema/index.js";
import {
  canSplitTableCell,
  getMergeDirection,
  getSelectedCellRectangle,
  mergeTableCells,
  splitTableCell,
  type MergeTarget,
} from "./cellCommands.js";
import {
  canMoveRowsOrColumns,
  moveRowsOrColumns,
  type Move,
} from "./moveRowsOrColumns.js";
import {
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

/** Runs table operations against the current editor document. */
export const TableBehaviorExtension = createExtension(({ editor }) => ({
  key: "table-behavior",

  getCellColors(input: CellTarget) {
    return editor.transact(({ doc }) => {
      const cell = resolveTargetCell(doc, input);
      return cell
        ? getHandleColors(cell.grid, cell.span, "cell", editor.settings.tables)
        : undefined;
    });
  },

  setCellColor(
    input: CellTarget & { attribute: ColorAttribute; color: string },
  ): boolean {
    return editor.transact((tr) => {
      const cell = resolveTargetCell(tr.doc, input);
      return cell
        ? setHandleColor(
            tr,
            cell.grid,
            cell.span,
            "cell",
            editor.settings.tables,
            input.attribute,
            input.color,
          )
        : false;
    });
  },

  canSplitCell(input: CellTarget): boolean {
    return editor.transact(canSplitTableCell(input));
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

  /** Undefined when there is no cell rectangle; mixed values match no button. */
  isCellSelectionAligned(textAlignment: TableCellProps["textAlignment"]) {
    return editor.transact(({ selection }) => {
      const target = getSelectedCellRectangle(selection);
      if (!target) {
        return;
      }
      let aligned = true;
      target.selection.forEachCell((cell) => {
        aligned &&= cell.attrs.textAlignment === textAlignment;
      });
      return aligned;
    });
  },

  /** Update the selected cells without replacing their content or selection. */
  setCellSelectionTextAlignment(
    textAlignment: TableCellProps["textAlignment"],
  ): void {
    if (!editor.isEditable) {
      return;
    }
    editor.transact((tr) => {
      const target = getSelectedCellRectangle(tr.selection);
      target?.selection.forEachCell((cell, pos) => {
        if (cell.attrs.textAlignment !== textAlignment) {
          tr.setNodeAttribute(pos, "textAlignment", textAlignment);
        }
      });
    });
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

  getHandleColors(input: RowOrColumnTarget) {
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
    input: RowOrColumnTarget & {
      attribute: "textColor" | "backgroundColor";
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

  canReorderHandle({ id, axis, targetCell }: RowOrColumnTarget): boolean {
    return editor.transact(({ doc }) =>
      canMoveRowsOrColumns(doc, { id, axis, source: targetCell }),
    );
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

  /** Insert outside the hovered cell's full span. */
  insertAtHandle(
    input: RowOrColumnTarget & { side: "before" | "after" },
  ): void {
    editor.transact((tr) => {
      const cell = resolveTargetCell(tr.doc, input);
      const { axis, side } = input;
      if (!cell || (side !== "before" && side !== "after")) {
        return;
      }
      const { grid, span } = cell;
      if (axis === "row") {
        insertRow(tr, grid, side === "before" ? span.top : span.bottom);
      } else {
        insertColumn(tr, grid, side === "before" ? span.left : span.right);
      }
    });
  },

  /** Delete the hovered cell's full span, keeping at least one row and column. */
  deleteAtHandle(input: RowOrColumnTarget): boolean {
    return editor.transact((tr) => {
      const cell = resolveTargetCell(tr.doc, input);
      if (!cell) {
        return false;
      }
      const { grid, span } = cell;
      const { axis } = input;
      const [start, end, size] =
        axis === "row"
          ? [span.top, span.bottom, grid.map.height]
          : [span.left, span.right, grid.map.width];
      if (end - start === size) {
        return false;
      }
      deleteRowsOrColumns(tr, grid, axis, start, end);
      return true;
    });
  },

  /** Insert beside a zero-based logical row. Returns false if no row was inserted. */
  insertRow(input: RowTarget & { side: "before" | "after" }): boolean {
    return editor.transact((tr) => {
      const { id, rowIndex, side } = input;
      const target = resolveGrid(tr.doc, id);
      if (
        !target ||
        !Number.isInteger(rowIndex) ||
        rowIndex < 0 ||
        rowIndex >= target.map.height ||
        (side !== "before" && side !== "after")
      ) {
        return false;
      }

      const row = rowIndex + (side === "after" ? 1 : 0);
      insertRow(tr, target, row);
      return true;
    });
  },

  /** Delete a zero-based logical row (or the table if it was the last row). */
  deleteRow(input: RowTarget): boolean {
    return editor.transact((tr) => {
      const { id, rowIndex } = input;
      const target = resolveGrid(tr.doc, id);
      if (
        !target ||
        !Number.isInteger(rowIndex) ||
        rowIndex < 0 ||
        rowIndex >= target.map.height
      ) {
        return false;
      }

      if (target.map.height === 1) {
        removeBlock(tr, target);
      } else {
        deleteRowsOrColumns(tr, target, "row", rowIndex, rowIndex + 1);
      }
      return true;
    });
  },

  /** Insert beside a zero-based logical column. */
  insertColumn({
    id,
    columnIndex,
    side,
  }: {
    id: string;
    columnIndex: number;
    side: "before" | "after";
  }): void {
    editor.transact((tr) => {
      const target = resolveGrid(tr.doc, id);
      if (
        !target ||
        !Number.isInteger(columnIndex) ||
        columnIndex < 0 ||
        columnIndex >= target.map.width ||
        (side !== "before" && side !== "after")
      ) {
        return;
      }
      insertColumn(tr, target, columnIndex + (side === "after" ? 1 : 0));
    });
  },

  /** Delete a zero-based logical column, or remove the table if it was the last column. */
  deleteColumn({ id, columnIndex }: { id: string; columnIndex: number }): void {
    editor.transact((tr) => {
      const target = resolveGrid(tr.doc, id);
      if (
        !target ||
        !Number.isInteger(columnIndex) ||
        columnIndex < 0 ||
        columnIndex >= target.map.width
      ) {
        return;
      }
      if (target.map.width === 1) {
        removeBlock(tr, target);
      } else {
        deleteRowsOrColumns(tr, target, "column", columnIndex, columnIndex + 1);
      }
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
      const target = resolveGrid(tr.doc, id);
      if (
        !target ||
        !Number.isInteger(columnIndex) ||
        columnIndex < 0 ||
        columnIndex >= target.map.width ||
        !Number.isFinite(width) ||
        width <= 0
      ) {
        return;
      }

      const { map, table, tableStart } = target;
      for (let row = 0; row < map.height; row++) {
        const index = row * map.width + columnIndex;
        const pos = map.map[index];
        if (row > 0 && pos === map.map[index - map.width]) {
          continue;
        }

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
