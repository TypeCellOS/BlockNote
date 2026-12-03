import { Selection, TextSelection, type Transaction } from "prosemirror-state";
import {
  addColSpan,
  addRow,
  columnIsHeader,
  removeColumn,
  removeRow,
  TableMap,
  tableNodeTypes,
} from "prosemirror-tables";
import { removeBlockAt } from "../../api/blockManipulation/commands/replaceBlocks/replaceBlocks.js";
import { fixLayoutBlocksById } from "../../api/blockManipulation/layoutBlocks/fixLayoutBlock.js";
import { blockToNode } from "../../api/nodeConversions/blockToNode.js";
import { getNodeById } from "../../api/nodeUtil.js";
import { createExtension } from "../../editor/BlockNoteExtension.js";

type RowTarget = { id: string; rowIndex: number };

function getTableTarget(
  tr: Transaction,
  id: string,
  index: number,
  axis: "row" | "column",
) {
  const target = getNodeById(id, tr.doc);
  const table = target?.node.firstChild;
  if (
    !target ||
    table?.type.spec.tableRole !== "table" ||
    !Number.isInteger(index) ||
    index < 0
  ) {
    return;
  }

  const map = TableMap.get(table);
  const axisLength = axis === "row" ? map.height : map.width;
  if (
    index >= axisLength ||
    map.problems?.some(({ type }) => type !== "colwidth mismatch")
  ) {
    return;
  }

  return {
    map,
    table,
    tableStart: target.posBeforeNode + 2,
    top: 0,
    bottom: map.height,
    left: 0,
    right: map.width,
  };
}

/** Runs table operations against the current editor document. */
export const TableBehaviorExtension = createExtension(({ editor }) => ({
  key: "table-behavior",

  /** Insert beside a zero-based logical row. Returns false if no row was inserted. */
  insertRow(input: RowTarget & { side: "before" | "after" }): boolean {
    return editor.transact((tr) => {
      const { id, rowIndex, side } = input;
      const target = getTableTarget(tr, id, rowIndex, "row");
      if (!target || (side !== "before" && side !== "after")) {
        return false;
      }

      const { table, tableStart } = target;
      const row = rowIndex + (side === "after" ? 1 : 0);
      addRow(tr, target, row);

      if (table.type.name === "blockTable") {
        const schema = table.type.schema;
        let rowPos = tableStart;
        for (let index = 0; index < row; index++) {
          rowPos += table.child(index).nodeSize;
        }
        const insertedRow = tr.doc.nodeAt(rowPos)!;
        const cells = insertedRow.content.content.map((cell) =>
          cell.type.createChecked(
            cell.attrs,
            schema.nodes.blockTableCellContent.createChecked(
              undefined,
              blockToNode({ type: "paragraph" }, schema),
            ),
          ),
        );
        // Give each default paragraph an ID; tableEditing handles widths.
        tr.replaceWith(
          rowPos + 1,
          rowPos + 1 + insertedRow.content.size,
          cells,
        );
      }
      return true;
    });
  },

  /** Delete a zero-based logical row (or the table if it was the last row). */
  deleteRow(input: RowTarget): boolean {
    return editor.transact((tr) => {
      const { id, rowIndex } = input;
      const target = getTableTarget(tr, id, rowIndex, "row");
      if (!target) {
        return false;
      }

      const { map, tableStart } = target;
      if (map.height === 1) {
        const layoutBlocks = removeBlockAt(tr, tr.doc.resolve(tableStart - 2));
        fixLayoutBlocksById(tr, layoutBlocks);
        return true;
      }

      const { selection } = tr;
      const firstStep = tr.steps.length;
      const cellDepth = tr.doc.resolve(tableStart).depth + 2;
      removeRow(tr, target, rowIndex);

      if (
        !(selection instanceof TextSelection) ||
        !selection.empty ||
        !tr.mapping.slice(firstStep).mapResult(selection.head).deletedAcross
      ) {
        return true;
      }

      const table = tr.doc.nodeAt(tableStart - 1)!;
      const updatedMap = TableMap.get(table);
      const row = Math.min(rowIndex, updatedMap.height - 1);
      // Upstream reinserts a cell starting in this row if its rowspan
      // continues below. Its contents survive even though the mapping
      // treats their original positions as deleted.
      const oldCell = selection.$head.before(cellDepth) - tableStart;
      const { left, bottom } = map.findCell(oldCell);
      if (bottom > rowIndex + 1) {
        const movedCell = updatedMap.map[row * updatedMap.width + left];
        tr.setSelection(
          TextSelection.create(tr.doc, selection.head + movedCell - oldCell),
        );
      } else {
        const firstCell = updatedMap.map[row * updatedMap.width];
        tr.setSelection(
          Selection.near(tr.doc.resolve(tableStart + firstCell + 1)),
        );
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
      const target = getTableTarget(tr, id, columnIndex, "column");
      if (!target || (side !== "before" && side !== "after")) {
        return;
      }

      const { map, table, tableStart } = target;
      const column = columnIndex + (side === "after" ? 1 : 0);
      const atEdge = column === 0 || column === map.width;
      let referenceColumn: number | undefined = Math.max(0, column - 1);
      if (columnIsHeader(map, table, referenceColumn)) {
        referenceColumn = atEdge ? undefined : column;
      }

      const firstStep = tr.steps.length;
      // Follow upstream addColumn, but map the live positions through only
      // this insertion's steps. Earlier steps are already reflected in the map.
      for (let row = 0; row < map.height; row++) {
        const index = row * map.width + column;
        const mapping = tr.mapping.slice(firstStep);
        if (!atEdge && map.map[index - 1] === map.map[index]) {
          const pos = map.map[index];
          const cell = table.nodeAt(pos)!;
          const { colspan, rowspan, colwidth } = cell.attrs;
          tr.setNodeMarkup(
            mapping.map(tableStart + pos),
            null,
            addColSpan(
              { ...cell.attrs, colspan, rowspan, colwidth },
              column - map.colCount(pos),
            ),
          );
          row += rowspan - 1;
          continue;
        }

        const cellType =
          referenceColumn === undefined
            ? tableNodeTypes(tr.doc.type.schema).cell
            : table.nodeAt(map.map[row * map.width + referenceColumn])!.type;
        const cell =
          table.type.name === "blockTable"
            ? cellType.createChecked(
                undefined,
                tr.doc.type.schema.nodes.blockTableCellContent.createChecked(
                  undefined,
                  blockToNode({ type: "paragraph" }, tr.doc.type.schema),
                ),
              )
            : cellType.createAndFill()!;
        tr.insert(
          mapping.map(tableStart + map.positionAt(row, column, table)),
          cell,
        );
      }
    });
  },

  /** Delete a zero-based logical column, or remove the table if it was the last column. */
  deleteColumn({ id, columnIndex }: { id: string; columnIndex: number }): void {
    editor.transact((tr) => {
      const target = getTableTarget(tr, id, columnIndex, "column");
      if (!target) {
        return;
      }

      const { map, tableStart } = target;
      if (map.width === 1) {
        const layoutBlocks = removeBlockAt(tr, tr.doc.resolve(tableStart - 2));
        fixLayoutBlocksById(tr, layoutBlocks);
        return;
      }

      const { selection } = tr;
      const firstStep = tr.steps.length;
      const cellDepth = tr.doc.resolve(tableStart).depth + 2;
      removeColumn(tr, target, columnIndex);

      if (
        selection instanceof TextSelection &&
        selection.empty &&
        tr.mapping.slice(firstStep).mapResult(selection.head).deletedAcross
      ) {
        const oldCell = selection.$head.before(cellDepth) - tableStart;
        const { top } = map.findCell(oldCell);
        const table = tr.doc.nodeAt(tableStart - 1)!;
        const updatedMap = TableMap.get(table);
        const column = Math.min(columnIndex, updatedMap.width - 1);
        const cell = updatedMap.map[top * updatedMap.width + column];
        tr.setSelection(Selection.near(tr.doc.resolve(tableStart + cell + 1)));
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
      const target = getTableTarget(tr, id, columnIndex, "column");
      if (!target || !Number.isFinite(width) || width <= 0) {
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
