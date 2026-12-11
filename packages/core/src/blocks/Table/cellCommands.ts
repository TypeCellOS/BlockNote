import { EditorState, type Transaction } from "prosemirror-state";
import {
  cellAround,
  cellNear,
  CellSelection,
  findTable,
  mergeCells,
  splitCell,
  TableMap,
} from "prosemirror-tables";
import type { TableCellProps } from "../../schema/index.js";
import {
  isTableCellNode,
  isTableCellSelection,
} from "../defaultBlockTypeGuards.js";
import {
  getCellOffset,
  getGrid,
  resolveGrid,
  type CellTarget,
  type RelativeCellIndices,
} from "./grid.js";
import { createEmptyBlockTableCellBody } from "./structure.js";

export type MergeTarget = {
  id: string;
  anchor: RelativeCellIndices;
  head: RelativeCellIndices;
};

export function setCellSelection(
  tr: Transaction,
  { id, anchor, head }: MergeTarget,
) {
  const grid = resolveGrid(tr.doc, id);
  if (!grid) {
    return false;
  }
  const start = getCellOffset(tr.doc, grid, anchor);
  const end = getCellOffset(tr.doc, grid, head);
  if (start === undefined || end === undefined) {
    return false;
  }
  tr.setSelection(
    CellSelection.create(
      tr.doc,
      grid.tableStart + start,
      grid.tableStart + end,
    ),
  );
  return true;
}

/** Returns the physical cell coordinates covered by the current selection. */
export function getCellSelection(tr: Transaction) {
  const { selection } = tr;
  let $fromCell = selection.$from;
  let $toCell = selection.$to;
  if (isTableCellSelection(selection)) {
    for (const range of selection.ranges) {
      $fromCell = $fromCell.min(range.$from);
      $toCell = $toCell.max(range.$to);
    }
  } else {
    // A simple table paragraph is a direct child of the cell.
    if (
      !$fromCell.depth ||
      !$toCell.depth ||
      !isTableCellNode($fromCell.node(-1)) ||
      !isTableCellNode($toCell.node(-1))
    ) {
      return undefined;
    }
    $fromCell = tr.doc.resolve($fromCell.before());
    $toCell = tr.doc.resolve($toCell.before());
  }

  const tableDepth = $fromCell.depth - 2;
  if ($fromCell.start(tableDepth) !== $toCell.start($toCell.depth - 2)) {
    return undefined;
  }
  const from = { row: $fromCell.index(tableDepth), col: $fromCell.index(-1) };
  const to = { row: $toCell.index(tableDepth), col: $toCell.index(-1) };
  const cells: RelativeCellIndices[] = [];
  if (isTableCellSelection(selection)) {
    selection.forEachCell((_cell, pos) => {
      const $cell = tr.doc.resolve(pos);
      cells.push({ row: $cell.index(tableDepth), col: $cell.index() });
    });
    return { from, to, cells };
  }
  for (let row = from.row; row <= to.row; row++) {
    for (let col = from.col; col <= to.col; col++) {
      cells.push({ row, col });
    }
  }
  return { from, to, cells };
}

function getSplitTarget(tr: Transaction, input?: CellTarget) {
  if (input) {
    const grid = resolveGrid(tr.doc, input.id);
    const offset = grid && getCellOffset(tr.doc, grid, input.targetCell);
    if (!grid || offset === undefined) {
      return;
    }
    const cellPos = grid.tableStart + offset;
    return { grid, cellPos, selection: CellSelection.create(tr.doc, cellPos) };
  }

  const { selection } = tr;
  const [from, to] =
    selection instanceof CellSelection
      ? [selection.$anchorCell, selection.$headCell]
      : [cellAround(selection.$from), cellAround(selection.$to)];
  if (!from || from.pos !== to?.pos) {
    return;
  }
  const table = findTable(from);
  const grid = table && getGrid(table.node, table.start);
  return grid ? { grid, cellPos: from.pos, selection } : undefined;
}

export function splitTableCell(input?: CellTarget) {
  return (tr: Transaction): boolean => {
    const target = getSplitTarget(tr, input);
    if (!target) {
      return false;
    }
    const { grid, cellPos, selection } = target;
    const { table, map, tableStart } = grid;
    const state = EditorState.create({ doc: tr.doc, selection });
    return splitCell(state, (result) => {
      for (const step of result.steps) {
        tr.step(step);
      }
      if (!input && selection instanceof CellSelection) {
        tr.setSelection(result.selection.getBookmark().resolve(tr.doc));
      }

      if (table.type.name === "blockTable") {
        // Give each newly split cell its own paragraph ID. Work right to left
        // so replacing a body does not invalidate the remaining offsets.
        const rect = map.findCell(cellPos - tableStart);
        const splitMap = TableMap.get(tr.doc.nodeAt(tableStart - 1)!);
        for (const offset of splitMap.cellsInRect(rect).reverse()) {
          const pos = tableStart + offset;
          if (pos !== cellPos) {
            tr.replaceWith(
              pos + 1,
              pos + tr.doc.nodeAt(pos)!.nodeSize - 1,
              createEmptyBlockTableCellBody(table.type.schema),
            );
          }
        }
      }
    });
  };
}

function getMergeTarget(
  tr: Pick<Transaction, "doc" | "selection">,
  input?: MergeTarget,
) {
  if (input) {
    const grid = resolveGrid(tr.doc, input.id);
    if (!grid) {
      return;
    }
    const anchor = getCellOffset(tr.doc, grid, input.anchor);
    const head = getCellOffset(tr.doc, grid, input.head);
    if (anchor === undefined || head === undefined) {
      return;
    }
    const { tableStart } = grid;
    return {
      grid,
      selection: CellSelection.create(
        tr.doc,
        tableStart + anchor,
        tableStart + head,
      ),
    };
  }

  return getSelectedCellRectangle(tr.selection);
}

export function getSelectedCellRectangle(selection: Transaction["selection"]) {
  if (!(selection instanceof CellSelection)) {
    return;
  }
  const table = findTable(selection.$anchorCell);
  if (!table || findTable(selection.$headCell)?.start !== table.start) {
    return;
  }
  const grid = getGrid(table.node, table.start);
  return grid ? { grid, selection } : undefined;
}

export function isCellSelectionAligned(
  selection: Transaction["selection"],
  alignment: TableCellProps["textAlignment"],
) {
  if (selection instanceof CellSelection) {
    const target = getSelectedCellRectangle(selection);
    if (!target) {
      return;
    }
    let aligned = true;
    target.selection.forEachCell((cell) => {
      aligned &&= cell.attrs.textAlignment === alignment;
    });
    return aligned;
  }

  const { $from, $to } = selection;
  if (
    !$from.depth ||
    !$to.depth ||
    !isTableCellNode($from.node(-1)) ||
    !isTableCellNode($to.node(-1))
  ) {
    return;
  }
  const from = cellAround($from);
  const to = cellAround($to);
  if (!from || !to || from.index() > to.index()) {
    return;
  }
  const table = findTable(from);
  if (
    table?.node.type.name !== "table" ||
    findTable(to)?.start !== table.start
  ) {
    return;
  }
  // Text ranges use physical cells, unlike a rectangular CellSelection.
  for (let row = from.index(-1); row <= to.index(-1); row++) {
    for (let col = from.index(); col <= to.index(); col++) {
      if (
        table.node.child(row).maybeChild(col)?.attrs.textAlignment !== alignment
      ) {
        return false;
      }
    }
  }
  return true;
}

export function setCellTextAlignment(
  tr: Transaction,
  alignment: TableCellProps["textAlignment"],
): boolean {
  const { selection } = tr;
  if (selection instanceof CellSelection) {
    const target = getSelectedCellRectangle(selection);
    if (!target) {
      return false;
    }
    target.selection.forEachCell((cell, pos) => {
      if (cell.attrs.textAlignment !== alignment) {
        tr.setNodeAttribute(pos, "textAlignment", alignment);
      }
    });
    return true;
  }

  const { $head } = selection;
  // Match setCellAttr's text-selection behavior: only the head cell is edited.
  const cell =
    cellAround($head) ??
    ($head.parent.type.spec.tableRole === "row" ? cellNear($head) : undefined);
  if (
    !cell?.nodeAfter ||
    findTable(cell)?.node.type.name !== "table" ||
    cell.nodeAfter.attrs.textAlignment === alignment
  ) {
    return false;
  }
  tr.setNodeAttribute(cell.pos, "textAlignment", alignment);
  return true;
}

export function getMergeDirection(tr: Pick<Transaction, "doc" | "selection">) {
  const target = getMergeTarget(tr);
  if (!target) {
    return;
  }
  const {
    grid: { map, tableStart },
    selection,
  } = target;
  if (!mergeCells(EditorState.create({ doc: tr.doc, selection }))) {
    return;
  }
  return map.colCount(selection.$anchorCell.pos - tableStart) ===
    map.colCount(selection.$headCell.pos - tableStart)
    ? "vertical"
    : "horizontal";
}

export function mergeTableCells(input?: MergeTarget) {
  return (tr: Transaction): boolean => {
    const target = getMergeTarget(tr, input);
    if (!target) {
      return false;
    }
    const {
      grid: { map, table, tableStart },
      selection,
    } = target;
    const state = EditorState.create({ doc: tr.doc, selection });
    return mergeCells(state, (result) => {
      for (const step of result.steps) {
        tr.step(step);
      }
      const { top, left, right } = map.rectBetween(
        selection.$anchorCell.pos - tableStart,
        selection.$headCell.pos - tableStart,
      );
      const topRow = map.map.slice(
        top * map.width + left,
        top * map.width + right,
      );
      const pos = tableStart + topRow[0];
      const merged = tr.doc.nodeAt(pos)!;
      // Carry widths from the original grid, including pending width repairs.
      const repairs = new Map<number, number[]>();
      for (const problem of map.problems ?? []) {
        if (problem.type === "colwidth mismatch") {
          repairs.set(problem.pos, problem.colwidth);
        }
      }
      const widths = topRow.map((offset, index): number => {
        const width =
          repairs.get(offset) ?? table.nodeAt(offset)!.attrs.colwidth;
        return width?.[left + index - map.colCount(offset)] ?? 0;
      });
      if (
        widths.some(
          (width, index) => width !== (merged.attrs.colwidth?.[index] ?? 0),
        )
      ) {
        tr.setNodeAttribute(pos, "colwidth", widths);
      }

      if (table.type.name === "blockTable") {
        // Upstream appends entire cell bodies in grid order. Join only their
        // wrapper boundaries so that ordinary blocks and their IDs stay intact.
        const boundaries: number[] = [];
        merged.forEach((_body, offset) => {
          if (offset > 0) {
            boundaries.push(pos + 1 + offset);
          }
        });
        for (const boundary of boundaries.reverse()) {
          tr.join(boundary);
        }
      }
      if (!input) {
        tr.setSelection(CellSelection.create(tr.doc, pos));
      }
    });
  };
}
