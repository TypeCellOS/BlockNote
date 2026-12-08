import type { Transaction } from "prosemirror-state";
import type { Rect, TableMap } from "prosemirror-tables";
import {
  getAxisRange,
  getAxisStrip,
  getCellOffsetsOverlappingRect,
  type Axis,
  type Grid,
} from "./grid.js";

export type ColorAttribute = "textColor" | "backgroundColor";
type ColorSettings = { cellTextColor: boolean; cellBackgroundColor: boolean };

function getHandleCellOffsets(map: TableMap, rect: Rect, axis: Axis | "cell") {
  if (axis === "cell") {
    return getCellOffsetsOverlappingRect(map, rect);
  }
  const { start, end } = getAxisRange(rect, axis);
  return getCellOffsetsOverlappingRect(
    map,
    getAxisStrip(map, axis, start, end),
  );
}

/** Read the colors of all cells intersecting the hovered span on this axis. */
export function getHandleColors(
  { table, map }: Grid,
  rect: Rect,
  axis: Axis | "cell",
  settings: ColorSettings,
): Partial<Record<ColorAttribute, string>> | undefined {
  if (!settings.cellTextColor && !settings.cellBackgroundColor) {
    return;
  }
  const cells = Array.from(getHandleCellOffsets(map, rect, axis), (offset) =>
    table.nodeAt(offset)!,
  );
  const colors: Partial<Record<ColorAttribute, string>> = {};
  function uniformColor(attribute: ColorAttribute): string {
    const color: string = cells[0].attrs[attribute];
    return cells.every((cell) => cell.attrs[attribute] === color)
      ? color
      : "default";
  }
  if (settings.cellTextColor) {
    colors.textColor = uniformColor("textColor");
  }
  if (settings.cellBackgroundColor) {
    colors.backgroundColor = uniformColor("backgroundColor");
  }
  return colors;
}

/** Update each intersecting cell once, preserving its body and selection mapping. */
export function setHandleColor(
  tr: Transaction,
  { table, map, tableStart }: Grid,
  rect: Rect,
  axis: Axis | "cell",
  settings: ColorSettings,
  attribute: ColorAttribute,
  color: string,
): boolean {
  if (
    !(attribute === "textColor"
      ? settings.cellTextColor
      : settings.cellBackgroundColor)
  ) {
    return false;
  }
  let changed = false;
  for (const offset of getHandleCellOffsets(map, rect, axis)) {
    if (table.nodeAt(offset)!.attrs[attribute] !== color) {
      tr.setNodeAttribute(tableStart + offset, attribute, color);
      changed = true;
    }
  }
  return changed;
}
