import type { Node, ResolvedPos, Schema } from "prosemirror-model";
import { Selection, TextSelection, type Transaction } from "prosemirror-state";
import {
  addColSpan,
  columnIsHeader,
  removeColumn,
  rowIsHeader,
  TableMap,
  tableNodeTypes,
} from "prosemirror-tables";
import { fixLayoutBlocksById } from "../../api/blockManipulation/layoutBlocks/fixLayoutBlock.js";
import { removeBlockAt } from "../../api/blockManipulation/commands/replaceBlocks/replaceBlocks.js";
import { blockToNode } from "../../api/nodeConversions/blockToNode.js";
import {
  getAxisExtent,
  getAxisStrip,
  getCellOffsetsOverlappingRect,
  type Axis,
  type Grid,
} from "./grid.js";
import { getHeaderCounts } from "./headers.js";

export function createEmptyBlockTableCellBody(schema: Schema) {
  return schema.nodes.blockTableCellContent.createChecked(
    undefined,
    blockToNode({ type: "paragraph" }, schema),
  );
}

function createEmptyCellBody(table: Node) {
  // The shared cell type defaults to inline content in mixed schemas.
  return table.type.name === "blockTable"
    ? createEmptyBlockTableCellBody(table.type.schema)
    : undefined;
}

// Keep upstream's header inference while stepping over the full colspan of a
// crossing rowspan and selecting the body kind for the owning table.
export function insertRow(
  tr: Transaction,
  { table, tableStart, map }: Grid,
  row: number,
) {
  const types = tableNodeTypes(table.type.schema);
  const rowPos = tr.doc.resolve(tableStart).posAtIndex(row);
  let referenceRow: number | undefined = Math.max(0, row - 1);
  if (rowIsHeader(map, table, referenceRow)) {
    referenceRow = row === 0 || row === map.height ? undefined : row;
  }
  const cells = [];
  for (let col = 0; col < map.width;) {
    const index = row * map.width + col;
    const offset = map.map[index];
    if (row > 0 && row < map.height && offset === map.map[index - map.width]) {
      const { colspan, rowspan } = table.nodeAt(offset)!.attrs;
      tr.setNodeAttribute(tableStart + offset, "rowspan", rowspan + 1);
      col += colspan;
    } else {
      const isHeader =
        referenceRow !== undefined &&
        table.nodeAt(map.map[referenceRow * map.width + col])!.type ===
          types.header_cell;
      const type = isHeader ? types.header_cell : types.cell;
      cells.push(type.createAndFill(undefined, createEmptyCellBody(table))!);
      col++;
    }
  }
  tr.insert(rowPos, types.row.create(null, cells));
}

export function insertColumn(
  tr: Transaction,
  { map, table, tableStart }: Grid,
  column: number,
) {
  const types = tableNodeTypes(table.type.schema);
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

    const isHeader =
      referenceColumn !== undefined &&
      table.nodeAt(map.map[row * map.width + referenceColumn])!.type ===
        types.header_cell;
    const cellType = isHeader ? types.header_cell : types.cell;
    tr.insert(
      mapping.map(tableStart + map.positionAt(row, column, table)),
      cellType.createAndFill(undefined, createEmptyCellBody(table))!,
    );
  }
}

function isEmptyCell($cell: ResolvedPos) {
  const cell = $cell.parent;
  if ($cell.node(-2).type.name === "table") {
    // A merged simple cell can contain more than one paragraph.
    return (
      cell.childCount > 0 &&
      cell.children.every(
        (body) =>
          body.type.name === "tableParagraph" && body.content.size === 0,
      )
    );
  }
  const body = cell.firstChild;
  if (cell.childCount !== 1 || body?.type.name !== "blockTableCellContent") {
    return false;
  }
  const block = body.firstChild;
  const paragraph = block?.firstChild;
  if (body.childCount !== 1 || !block || paragraph?.type.name !== "paragraph") {
    return false;
  }
  const defaultBlock = block.type.schema.nodes.blockContainer.create(
    undefined,
    paragraph.type.create(),
  );
  // An ID-bearing default paragraph is still empty. Preserve any other block
  // structure, non-default properties, and inline atoms with no text.
  return (
    block.hasMarkup(
      defaultBlock.type,
      { ...defaultBlock.attrs, id: block.attrs.id },
      defaultBlock.marks,
    ) && block.content.eq(defaultBlock.content)
  );
}

export function resizeTableEdge(
  tr: Transaction,
  grid: Grid,
  axis: Axis,
  delta: number,
): boolean {
  const { table, tableStart, map } = grid;
  const extent = getAxisExtent(map, axis);
  const requestedExtent = extent + delta;
  if (!Number.isSafeInteger(requestedExtent) || requestedExtent < 1) {
    return false;
  }

  if (delta < 0) {
    const spanAttr = axis === "row" ? "rowspan" : "colspan";
    const strip = getAxisStrip(map, axis, requestedExtent, extent);
    // Validate the entire requested strip before deleting any part of it.
    for (const offset of getCellOffsetsOverlappingRect(map, strip)) {
      const $cell = tr.doc.resolve(tableStart + offset + 1);
      if ($cell.parent.attrs[spanAttr] !== 1 || !isEmptyCell($cell)) {
        return false;
      }
    }
    deleteRowsOrColumns(tr, grid, axis, requestedExtent, extent);
    return true;
  }

  if (delta === 0) {
    return true;
  }
  // Bound synchronous allocation even for programmatic resize requests.
  const crossExtent = axis === "row" ? map.width : map.height;
  if (requestedExtent * crossExtent > 100_000) {
    return false;
  }

  const { rows, columns } = getHeaderCounts(table, map);
  const types = tableNodeTypes(table.type.schema);
  function emptyCell(header: boolean) {
    const type = header ? types.header_cell : types.cell;
    return type.createAndFill(undefined, createEmptyCellBody(table))!;
  }
  const $table = tr.doc.resolve(tableStart);
  if (axis === "row") {
    tr.insert(
      $table.posAtIndex(map.height),
      Array.from({ length: delta }, () =>
        types.row.create(
          null,
          Array.from({ length: map.width }, (_, col) =>
            emptyCell(col < columns),
          ),
        ),
      ),
    );
  } else {
    let inserted = 0;
    for (let row = 0; row < map.height; row++) {
      const cells = Array.from({ length: delta }, () => emptyCell(row < rows));
      tr.insert($table.posAtIndex(row + 1) - 1 + inserted, cells);
      for (const cell of cells) {
        inserted += cell.nodeSize;
      }
    }
  }
  return true;
}

// Adapt upstream removeRow: recompute the map index after skipping a colspan
// so the next cell's rowspan is still adjusted.
function removeRow(
  tr: Transaction,
  { table, tableStart, map }: Grid,
  row: number,
) {
  const rowPos = tr.doc.resolve(tableStart).posAtIndex(row);
  const firstStep = tr.steps.length;
  tr.delete(rowPos, rowPos + table.child(row).nodeSize);

  for (let col = 0; col < map.width;) {
    const index = row * map.width + col;
    const offset = map.map[index];
    const cell = table.nodeAt(offset)!;
    const { colspan, rowspan } = cell.attrs;
    const mapping = tr.mapping.slice(firstStep);
    if (offset === map.map[index - map.width]) {
      tr.setNodeAttribute(
        mapping.map(tableStart + offset),
        "rowspan",
        rowspan - 1,
      );
    } else if (offset === map.map[index + map.width]) {
      const nextRowPos = tableStart + map.positionAt(row + 1, col, table);
      tr.insert(
        mapping.map(nextRowPos),
        cell.type.create({ ...cell.attrs, rowspan: rowspan - 1 }, cell.content),
      );
    }
    col += colspan;
  }
}

export function removeBlock(tr: Transaction, { tableStart }: Grid) {
  const affectedLayouts = removeBlockAt(tr, tr.doc.resolve(tableStart - 2));
  fixLayoutBlocksById(tr, affectedLayouts);
}

/** Delete a range of rows or columns, leaving a table to restore the caret in. */
export function deleteRowsOrColumns(
  tr: Transaction,
  grid: Grid,
  axis: Axis,
  start: number,
  end: number,
) {
  const { tableStart, map } = grid;
  const { selection } = tr;
  const firstStep = tr.steps.length;

  // Work backwards so indices still refer to the same rows or columns.
  let current = grid;
  for (let index = end - 1; index >= start; index--) {
    if (axis === "row") {
      removeRow(tr, current, index);
    } else {
      removeColumn(
        tr,
        {
          ...current,
          top: 0,
          bottom: current.map.height,
          left: 0,
          right: current.map.width,
        },
        index,
      );
    }
    const table = tr.doc.nodeAt(tableStart - 1)!;
    current = { ...current, table, map: TableMap.get(table) };
  }

  // Recover once from the original caret. Per-line fallbacks can drift into
  // a crossing rowspan and lose the caret's original row.
  const cellDepth = tr.doc.resolve(tableStart).depth + 2;
  if (
    !(selection instanceof TextSelection) ||
    !selection.empty ||
    !tr.mapping.slice(firstStep).mapResult(selection.head).deletedAcross ||
    selection.$head.depth < cellDepth ||
    selection.$head.start(cellDepth - 2) !== tableStart
  ) {
    return;
  }

  const oldCell = selection.$head.before(cellDepth) - tableStart;
  const { top, left, bottom } = map.findCell(oldCell);
  const updated = current.map;
  const row = axis === "row" ? Math.min(start, updated.height - 1) : top;
  if (axis === "row" && bottom > end) {
    // The row was deleted, but the spanning cell and its content survived.
    const movedCell = updated.map[row * updated.width + left];
    tr.setSelection(
      TextSelection.create(tr.doc, selection.head + movedCell - oldCell),
    );
    return;
  }
  const col = axis === "row" ? 0 : Math.min(start, updated.width - 1);
  const cell = updated.map[row * updated.width + col];
  tr.setSelection(Selection.near(tr.doc.resolve(tableStart + cell + 1)));
}
