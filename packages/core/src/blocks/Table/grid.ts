import type { Node } from "prosemirror-model";
import { TableMap } from "prosemirror-tables";
import type { RelativeCellIndices } from "../../api/blockManipulation/tables/tables.js";
import { getNodeById } from "../../api/nodeUtil.js";

export type Axis = "row" | "column";
/** Identifies the rows or columns covered by a cell in a specific table block. */
export type RowOrColumnTarget = {
  id: string;
  axis: Axis;
  /** Physical row and child-cell indices, before accounting for spans. */
  targetCell: RelativeCellIndices;
};

export function resolveGrid(doc: Node, id: string) {
  const target = getNodeById(id, doc);
  const table = target?.node.firstChild;
  if (!target || table?.type.spec.tableRole !== "table") {
    return;
  }

  const map = TableMap.get(table);
  // Grid edits assume every slot belongs to a cell and its spans fit.
  // A column width mismatch leaves that geometry intact.
  if (map.problems?.some(({ type }) => type !== "colwidth mismatch")) {
    return;
  }

  return {
    map,
    table,
    tableStart: target.posBeforeNode + 2,
  };
}

export type Grid = NonNullable<ReturnType<typeof resolveGrid>>;

export function resolveTargetCell(
  doc: Node,
  { id, targetCell }: RowOrColumnTarget,
) {
  const grid = resolveGrid(doc, id);
  if (!grid) {
    return;
  }
  const span = getCellSpan(doc, grid, targetCell);
  return span ? { grid, span } : undefined;
}

export function getCellSpan(
  doc: Node,
  { table, tableStart, map }: Grid,
  { row, col }: RelativeCellIndices,
) {
  if (
    !Number.isInteger(row) ||
    !Number.isInteger(col) ||
    !table.maybeChild(row)?.maybeChild(col)
  ) {
    return;
  }
  const $row = doc.resolve(doc.resolve(tableStart).posAtIndex(row) + 1);
  return map.findCell($row.posAtIndex(col) - tableStart);
}
