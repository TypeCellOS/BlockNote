import { Slice, type Node } from "prosemirror-model";
import type { Transaction } from "prosemirror-state";
import { TableMap } from "prosemirror-tables";
import { Mapping, ReplaceStep } from "prosemirror-transform";
import {
  crossesMergedCell,
  getAxisExtent,
  getAxisRange,
  getAxisStrip,
  getCellOffsetsOverlappingRect,
  getCellSpan,
  resolveGrid,
  type Axis,
  type Grid,
  type RelativeCellIndices,
} from "./grid.js";
import { getHeaderCounts, setHeaderRoles } from "./headers.js";

export type MoveSource = {
  id: string;
  axis: Axis;
  source: RelativeCellIndices;
};

export type Move = MoveSource & { destination: RelativeCellIndices };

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
  const { start, end } = getAxisRange(span, axis);
  // A range covering the whole axis has nowhere to move.
  if (start === 0 && end === getAxisExtent(map, axis)) {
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
  const { start: destinationStart, end: destinationEnd } = getAxisRange(
    destination,
    input.axis,
  );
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
  const headers = getHeaderCounts(table, map);
  if (headers.rows || headers.columns) {
    const movedTable = tr.doc.nodeAt(tableStart - 1)!;
    setHeaderRoles(
      tr,
      { table: movedTable, tableStart, map: TableMap.get(movedTable) },
      headers,
    );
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

export function getReorderSourceStrip(doc: Node, input: MoveSource) {
  const source = resolveSource(doc, input);
  if (!source) {
    return;
  }
  const rect = getAxisStrip(
    source.grid.map,
    input.axis,
    source.start,
    source.end,
  );
  return {
    grid: source.grid,
    rect,
    offsets: getCellOffsetsOverlappingRect(source.grid.map, rect),
  };
}

export function getReorderDropTarget(doc: Node, input: Move) {
  const plan = resolveDrop(doc, input);
  if (!plan) {
    return;
  }
  const index = plan.after ? plan.gap - 1 : plan.gap;
  const offsets = getCellOffsetsOverlappingRect(
    plan.grid.map,
    getAxisStrip(plan.grid.map, input.axis, index, index + 1),
  );
  return {
    after: plan.after,
    offsets,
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
