import type { Node } from "prosemirror-model";
import { type Rect, TableMap } from "prosemirror-tables";
import { getNodeById } from "../../api/nodeUtil.js";

export type Axis = "row" | "column";
/** Physical row and child-cell indices, before accounting for spans. */
export type RelativeCellIndices = { row: number; col: number };

/** Identifies the rows or columns covered by a cell in a specific table block. */
export type CellTarget = {
  id: string;
  targetCell: RelativeCellIndices;
};
export type RowOrColumnTarget = CellTarget & { axis: Axis };

export function getAxisRange(rect: Rect, axis: Axis) {
  return axis === "row"
    ? { start: rect.top, end: rect.bottom }
    : { start: rect.left, end: rect.right };
}

export function getAxisExtent(map: TableMap, axis: Axis) {
  return axis === "row" ? map.height : map.width;
}

export function getAxisStrip(
  map: TableMap,
  axis: Axis,
  start: number,
  end: number,
): Rect {
  return axis === "row"
    ? { top: start, bottom: end, left: 0, right: map.width }
    : { top: 0, bottom: map.height, left: start, right: end };
}

/**
 * Returns each cell offset once if the cell occupies any slot in the rectangle.
 * Unlike TableMap.cellsInRect, this includes merged cells that start outside it.
 */
export function getCellOffsetsOverlappingRect(
  map: TableMap,
  { top, bottom, left, right }: Rect,
) {
  const offsets = new Set<number>();
  for (let row = top; row < bottom; row++) {
    for (let col = left; col < right; col++) {
      offsets.add(map.map[row * map.width + col]);
    }
  }
  return offsets;
}

/** Equal offsets on either side of an interior gap belong to a spanning cell. */
export function crossesMergedCell(map: TableMap, axis: Axis, gap: number) {
  if (gap === 0 || gap === getAxisExtent(map, axis)) {
    return false;
  }
  const isRow = axis === "row";
  const lineStride = isRow ? map.width : 1;
  const slotStride = isRow ? 1 : map.width;
  const slots = isRow ? map.width : map.height;
  for (let slot = 0; slot < slots; slot++) {
    const index = gap * lineStride + slot * slotStride;
    if (map.map[index] === map.map[index - lineStride]) {
      return true;
    }
  }
  return false;
}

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
  { table, tableStart }: Pick<Grid, "table" | "tableStart">,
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
