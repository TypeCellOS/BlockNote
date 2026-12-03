import type { Command } from "prosemirror-state";
import { addRow, TableMap } from "prosemirror-tables";
import { blockToNode } from "../../api/nodeConversions/blockToNode.js";
import { getNodeById } from "../../api/nodeUtil.js";

export type TableBehavior = {
  /** Insert beside a zero-based logical row of the current table with this ID. */
  insertRow(input: {
    id: string;
    rowIndex: number;
    side: "before" | "after";
  }): Command;
};

export function createTableBehavior(
  family: "table" | "blockTable",
): TableBehavior {
  return {
    insertRow({ id, rowIndex, side }) {
      return (state, dispatch) => {
        const target = getNodeById(id, state.doc);
        const table = target?.node.firstChild;
        if (
          !target ||
          table?.type.name !== family ||
          table.type.spec.tableRole !== "table" ||
          !Number.isInteger(rowIndex) ||
          rowIndex < 0 ||
          rowIndex >= table.childCount ||
          (side !== "before" && side !== "after")
        ) {
          return false;
        }

        const map = TableMap.get(table);
        if (map.problems?.some(({ type }) => type !== "colwidth mismatch")) {
          return false;
        }
        if (!dispatch) {
          return true;
        }

        const tableStart = target.posBeforeNode + 2;
        const row = rowIndex + (side === "after" ? 1 : 0);
        const tr = addRow(
          state.tr,
          {
            map,
            tableStart,
            table,
            top: 0,
            bottom: map.height,
            left: 0,
            right: map.width,
          },
          row,
        );

        if (family === "blockTable") {
          let rowPos = tableStart;
          for (let index = 0; index < row; index++) {
            rowPos += table.child(index).nodeSize;
          }
          const insertedRow = tr.doc.nodeAt(rowPos)!;
          const cells = insertedRow.content.content.map((cell) =>
            cell.type.createChecked(
              cell.attrs,
              state.schema.nodes.blockTableCellContent.createChecked(
                undefined,
                blockToNode({ type: "paragraph" }, state.schema),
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
        dispatch(tr);
        return true;
      };
    },
  };
}
