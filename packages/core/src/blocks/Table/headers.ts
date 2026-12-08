import type { Node } from "prosemirror-model";
import type { Transaction } from "prosemirror-state";
import {
  columnIsHeader,
  rowIsHeader,
  tableNodeTypes,
  type Rect,
  type TableMap,
} from "prosemirror-tables";
import { getAxisRange, type Axis, type Grid } from "./grid.js";

export function getHeaderCounts(table: Node, map: TableMap) {
  // A merged header counts in each row or column it covers. JSON describes
  // consecutive header rows from the top and columns from the start.
  let rows = 0;
  let columns = 0;
  if (!map.width || !map.height) {
    return { rows, columns };
  }
  while (rows < map.height && rowIsHeader(map, table, rows)) {
    rows++;
  }
  while (columns < map.width && columnIsHeader(map, table, columns)) {
    columns++;
  }
  return { rows, columns };
}

/** Set header types by logical cell origin, keeping attributes and bodies in place. */
export function setHeaderRoles(
  tr: Transaction,
  { table, map, tableStart }: Grid,
  { rows, columns }: { rows: number; columns: number },
  includesCell: (row: number, column: number) => boolean = () => true,
): boolean {
  const { cell: body, header_cell: header } = tableNodeTypes(table.type.schema);
  let changed = false;
  table.forEach((row, rowOffset, rowIndex) => {
    row.forEach((cell, cellOffset) => {
      const offset = rowOffset + 1 + cellOffset;
      const col = map.colCount(offset);
      if (!includesCell(rowIndex, col)) {
        return;
      }
      const type = rowIndex < rows || col < columns ? header : body;
      if (cell.type !== type) {
        tr.setNodeMarkup(tableStart + offset, type, cell.attrs);
        changed = true;
      }
    });
  });
  return changed;
}

/** Report whether headers are enabled in the first row or column's menu. */
export function getHeaderAtHandle(
  grid: Grid,
  rect: Rect,
  axis: Axis,
  headers: boolean,
): boolean | undefined {
  if (!headers || getAxisRange(rect, axis).start !== 0) {
    return;
  }
  const { rows, columns } = getHeaderCounts(grid.table, grid.map);
  return (axis === "row" ? rows : columns) > 0;
}

/**
 * Make the first row or column a header, or clear the existing header rows or
 * columns. A cell stays a header if its row or column is still a header.
 * Only the cell node type changes; its attributes and contents stay in place.
 */
export function setHeaderAtHandle(
  tr: Transaction,
  grid: Grid,
  rect: Rect,
  axis: Axis,
  headers: boolean,
  enabled: boolean,
): boolean {
  if (!headers || getAxisRange(rect, axis).start !== 0) {
    return false;
  }
  const { table, map } = grid;
  const { rows, columns } = getHeaderCounts(table, map);
  const currentHeaderCount = axis === "row" ? rows : columns;
  const hasHeaders = currentHeaderCount > 0;
  if (hasHeaders === enabled) {
    return false;
  }
  const newHeaderCount = enabled ? 1 : 0;
  let headerRows = rows;
  let headerColumns = columns;

  // When every cell is in the first row or column, both header toggles can
  // appear enabled. Turning either off must clear those same header cells.
  if (axis === "row") {
    headerRows = newHeaderCount;
    if (!enabled && table.children.slice(1).every((row) => !row.childCount)) {
      headerColumns = 0;
    }
  } else {
    headerColumns = newHeaderCount;
    if (!enabled) {
      const allCellsStartInFirstColumn = map.map.every(
        (offset, index) => offset === map.map[index - (index % map.width)],
      );
      if (allCellsStartInFirstColumn) {
        headerRows = 0;
      }
    }
  }

  const affectedHeaderCount = enabled ? newHeaderCount : currentHeaderCount;
  return setHeaderRoles(
    tr,
    grid,
    { rows: headerRows, columns: headerColumns },
    (row, col) => (axis === "row" ? row : col) < affectedHeaderCount,
  );
}
