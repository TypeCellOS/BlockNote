import type { Transaction } from "prosemirror-state";
import type { Rect, TableMap } from "prosemirror-tables";
import type { Axis, Grid } from "./grid.js";

export type ColorAttribute = "textColor" | "backgroundColor";
type ColorSettings = { cellTextColor: boolean; cellBackgroundColor: boolean };

function getHandleCellOffsets(map: TableMap, rect: Rect, axis: Axis | "cell") {
  const offsets = new Set<number>();
  const top = axis === "column" ? 0 : rect.top;
  const bottom = axis === "column" ? map.height : rect.bottom;
  const left = axis === "row" ? 0 : rect.left;
  const right = axis === "row" ? map.width : rect.right;
  for (let row = top; row < bottom; row++) {
    for (let col = left; col < right; col++) {
      offsets.add(map.map[row * map.width + col]);
    }
  }
  return offsets;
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
