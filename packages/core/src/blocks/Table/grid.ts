import type { Node } from "prosemirror-model";
import { TableMap } from "prosemirror-tables";
import type { RelativeCellIndices } from "../../api/blockManipulation/tables/tables.js";
import { getNodeById } from "../../api/nodeUtil.js";

export type Axis = "row" | "column";
/** Identifies the rows or columns covered by a cell in a specific table block. */
export type CellTarget = {
  id: string;
  /** Physical row and child-cell indices, before accounting for spans. */
  targetCell: RelativeCellIndices;
};
export type RowOrColumnTarget = CellTarget & { axis: Axis };

export function resolveGrid(doc: Node, id: string) {
  const target = getNodeById(id, doc);
  const table = target?.node.firstChild;
  if (!target || table?.type.spec.tableRole !== "table") {
    return;
  }

  return getGrid(table, target.posBeforeNode + 2);
}

export function getGrid(table: Node, tableStart: number) {
  const map = TableMap.get(table);
  // Grid edits assume every slot belongs to a cell and its spans fit.
  // A column width mismatch leaves that geometry intact.
  if (map.problems?.some(({ type }) => type !== "colwidth mismatch")) {
    return;
  }

  return {
    map,
    table,
    tableStart,
  };
}

export type Grid = NonNullable<ReturnType<typeof resolveGrid>>;

export function resolveTargetCell(doc: Node, { id, targetCell }: CellTarget) {
  const grid = resolveGrid(doc, id);
  if (!grid) {
    return;
  }
  const span = getCellSpan(doc, grid, targetCell);
  return span ? { grid, span } : undefined;
}

export function getCellSpan(doc: Node, grid: Grid, cell: RelativeCellIndices) {
  const offset = getCellOffset(doc, grid, cell);
  return offset === undefined ? undefined : grid.map.findCell(offset);
}

export function getCellOffset(
  doc: Node,
  { table, tableStart }: Grid,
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
  return $row.posAtIndex(col) - tableStart;
}
