import { Selection, TextSelection, type Transaction } from "prosemirror-state";
import { addRow, removeRow, TableMap } from "prosemirror-tables";
import { removeBlockAt } from "../../api/blockManipulation/commands/replaceBlocks/replaceBlocks.js";
import { fixLayoutBlocksById } from "../../api/blockManipulation/layoutBlocks/fixLayoutBlock.js";
import { blockToNode } from "../../api/nodeConversions/blockToNode.js";
import { getNodeById } from "../../api/nodeUtil.js";
import { createExtension } from "../../editor/BlockNoteExtension.js";

type RowTarget = { id: string; rowIndex: number };

function getRowTarget(tr: Transaction, { id, rowIndex }: RowTarget) {
  const target = getNodeById(id, tr.doc);
  const table = target?.node.firstChild;
  if (
    !target ||
    table?.type.spec.tableRole !== "table" ||
    !Number.isInteger(rowIndex) ||
    rowIndex < 0 ||
    rowIndex >= table.childCount
  ) {
    return;
  }

  const map = TableMap.get(table);
  if (map.problems?.some(({ type }) => type !== "colwidth mismatch")) {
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
      const target = getRowTarget(tr, input);
      const { rowIndex, side } = input;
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
      const target = getRowTarget(tr, input);
      if (!target) {
        return false;
      }

      const { map, tableStart } = target;
      const { rowIndex } = input;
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
}));
