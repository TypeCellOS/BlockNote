import { Slice, type Node } from "prosemirror-model";
import type { Transaction } from "prosemirror-state";
import { tableNodeTypes, TableMap } from "prosemirror-tables";
import { Mapping, ReplaceStep } from "prosemirror-transform";
import type { RelativeCellIndices } from "../../api/blockManipulation/tables/tables.js";
import { getCellSpan, resolveGrid, type Axis, type Grid } from "./grid.js";
import { getHeaderCounts } from "./headers.js";

export type MoveSource = {
  id: string;
  axis: Axis;
  source: RelativeCellIndices;
};

export type Move = MoveSource & { destination: RelativeCellIndices };

// A gap is indexed by the row or column immediately after it. Equal cell
// offsets on either side mean a merged cell crosses the gap.
function crossesMergedCell(map: TableMap, axis: Axis, gap: number) {
  if (axis === "row") {
    if (gap === 0 || gap === map.height) {
      return false;
    }
    for (let col = 0; col < map.width; col++) {
      if (
        map.map[(gap - 1) * map.width + col] === map.map[gap * map.width + col]
      ) {
        return true;
      }
    }
    return false;
  }

  if (gap === 0 || gap === map.width) {
    return false;
  }
  for (let row = 0; row < map.height; row++) {
    if (map.map[row * map.width + gap - 1] === map.map[row * map.width + gap]) {
      return true;
    }
  }
  return false;
}

function resolveSource(doc: Node, { id, axis, source }: MoveSource) {
  const grid = resolveGrid(doc, id);
  if (!grid) {
    return;
  }
  const span = getCellSpan(doc, grid, source);
  if (!span) {
    return;
  }

  const { map } = grid;
  const [start, end, count] =
    axis === "row"
      ? [span.top, span.bottom, map.height]
      : [span.left, span.right, map.width];
  // A range covering the whole axis has nowhere to move.
  if (start === 0 && end === count) {
    return;
  }
  // The target cell fits within this range, but a neighboring merged cell may
  // cross one of its edges. Moving the range would tear that cell in two.
  if (
    crossesMergedCell(map, axis, start) ||
    crossesMergedCell(map, axis, end)
  ) {
    return;
  }
  return { grid, start, end };
}

function resolveDrop(doc: Node, input: Move) {
  const source = resolveSource(doc, input);
  if (!source) {
    return;
  }
  const { grid, start, end } = source;
  const destination = getCellSpan(doc, grid, input.destination);
  if (!destination) {
    return;
  }
  const [destinationStart, destinationEnd] =
    input.axis === "row"
      ? [destination.top, destination.bottom]
      : [destination.left, destination.right];
  // Insert outside the destination cell's span, on the side of travel.
  // An overlapping destination is part of the range being moved.
  if (destinationStart < end && destinationEnd > start) {
    return;
  }
  const after = destinationStart >= end;
  const gap = after ? destinationEnd : destinationStart;
  if (crossesMergedCell(grid.map, input.axis, gap)) {
    return;
  }
  return { grid, start, end, after, gap };
}

function applyMove(
  tr: Transaction,
  axis: Axis,
  {
    grid,
    start,
    end,
    gap,
  }: {
    grid: Grid;
    start: number;
    end: number;
    gap: number;
  },
) {
  const { table, tableStart, map } = grid;
  const $table = tr.doc.resolve(tableStart);
  const moves =
    axis === "row"
      ? [
          {
            from: $table.posAtIndex(start),
            end: $table.posAtIndex(end),
            to: $table.posAtIndex(gap),
          },
        ]
      : Array.from({ length: map.height }, (_, row) => ({
          from: tableStart + map.positionAt(row, start, table),
          end: tableStart + map.positionAt(row, end, table),
          to: tableStart + map.positionAt(row, gap, table),
        }));

  const selection = tr.selection.getBookmark();
  const marks = tr.storedMarks;
  const mapping = new Mapping();
  const firstStep = tr.steps.length;
  // Upstream replaces the whole table. Move closed slices instead so positions
  // in the intervening content stay attached to their original nodes.
  for (const move of moves) {
    if (
      move.from === move.end ||
      move.to === move.from ||
      move.to === move.end
    ) {
      continue;
    }
    const from = mapping.map(move.from);
    const end = mapping.map(move.end);
    const to = mapping.map(move.to);
    const content = tr.doc.slice(from, end).content;
    const remove = new ReplaceStep(from, end, Slice.empty);
    tr.step(remove);
    const insertAt = remove.getMap().map(to);
    const insert = new ReplaceStep(
      insertAt,
      insertAt,
      new Slice(content, 0, 0),
    );
    tr.step(insert);
    // The bookmark also follows content inside the removed and reinserted slice.
    mapping.appendMap(remove.getMap());
    mapping.appendMap(insert.getMap(), mapping.maps.length - 1);
  }

  // The slices move the contents and spans; header types stay at the top
  // and start of the grid. Change only the cell wrappers after the move.
  const { rows, columns } = getHeaderCounts(table, grid.map);
  if (rows || columns) {
    const { cell: body, header_cell: header } = tableNodeTypes(
      table.type.schema,
    );
    const movedTable = tr.doc.nodeAt(tableStart - 1)!;
    const map = TableMap.get(movedTable);
    movedTable.forEach((row, rowOffset, rowIndex) => {
      row.forEach((cell, cellOffset) => {
        const offset = rowOffset + 1 + cellOffset;
        const colIndex = map.colCount(offset);
        const type = rowIndex < rows || colIndex < columns ? header : body;
        if (cell.type !== type) {
          tr.setNodeMarkup(tableStart + offset, type, cell.attrs);
        }
      });
    });
  }
  mapping.appendMapping(tr.mapping.slice(firstStep + mapping.maps.length));
  const restored = selection.map(mapping).resolve(tr.doc);
  if (!tr.selection.eq(restored)) {
    tr.setSelection(restored);
  }
  if (marks) {
    tr.setStoredMarks(marks);
  }
}

export function canMoveRowsOrColumns(doc: Node, input: MoveSource): boolean {
  return resolveSource(doc, input) !== undefined;
}

export function getReorderDropTarget(doc: Node, input: Move) {
  const plan = resolveDrop(doc, input);
  if (!plan) {
    return;
  }
  const {
    grid: { table, tableStart, map },
    gap,
    after,
  } = plan;
  const index = after ? gap - 1 : gap;
  const offsets =
    input.axis === "row"
      ? map.map.slice(index * map.width, (index + 1) * map.width)
      : Array.from(
          { length: map.height },
          (_, row) => map.map[row * map.width + index],
        );
  return {
    after,
    positions: Array.from(
      new Set(offsets),
      (offset) =>
        tableStart + offset + (after ? table.nodeAt(offset)!.nodeSize - 1 : 1),
    ),
  };
}

export function moveRowsOrColumns(tr: Transaction, input: Move): boolean {
  const plan = resolveDrop(tr.doc, input);
  if (!plan) {
    return false;
  }
  applyMove(tr, input.axis, plan);
  return true;
}
