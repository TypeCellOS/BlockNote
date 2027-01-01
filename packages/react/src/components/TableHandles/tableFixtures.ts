import { BlockNoteSchema, mapTableCell } from "@blocknote/core";
import { expect } from "vite-plus/test";
import { blockTable } from "../../../../core/src/blocks/block-table.js";
import { defaultBlockSpecs } from "../../../../core/src/blocks/defaultBlocks.js";

export const schema = BlockNoteSchema.create({
  blockSpecs: { ...defaultBlockSpecs, blockTable },
});

export const viewProps = {
  tableHandles: false,
  sideMenu: false,
  formattingToolbar: false,
  linkToolbar: false,
  slashMenu: false,
};

export const tableTypes = ["table", "blockTable"] as const;
// https://github.com/TypeCellOS/BlockNote/issues/3208
// Mantine renders a focus placeholder directly inside role="menu".
export const menuViolations = [
  {
    id: "aria-required-children",
    nodes: [
      {
        any: [
          {
            id: "aria-required-children",
            data: { messageKey: "unallowed", values: "[role=presentation]" },
          },
        ],
      },
    ],
  },
];
type TableType = (typeof tableTypes)[number];

export function tableFixture(
  type: TableType,
  layout: "small" | "large" | "rowspan" | "colspan" = "small",
) {
  const rows = {
    small: [
      ["A", "B"],
      ["C", "D"],
    ],
    large: [
      ["A", "B", "C"],
      ["D", "E", "F"],
      ["G", "H", "I"],
    ],
    rowspan: [["A", "B"], ["D"]],
    colspan: [["A"], ["C", "D"]],
  }[layout];
  const columnWidths = layout === "large" ? [130, 170, 210] : undefined;
  const props = (text: string) =>
    text === "A" && (layout === "rowspan" || layout === "colspan")
      ? { [layout]: 2 }
      : {};
  return {
    id: "table",
    ...(type === "table"
      ? {
          type,
          content: {
            type: "tableContent",
            columnWidths,
            rows: rows.map((row) => ({
              cells: row.map((text) => ({
                type: "tableCell" as const,
                props: props(text),
                content: text,
              })),
            })),
          },
        }
      : {
          type,
          content: {
            type: "blockTableContent",
            columnWidths,
            rows: rows.map((row) => ({
              cells: row.map((text) => ({
                type: "blockTableCell" as const,
                props: props(text),
                content: [{ id: `cell-${text}`, content: text }],
              })),
            })),
          },
        }),
  } satisfies typeof schema.PartialBlock;
}

export function tableDocument(...args: Parameters<typeof tableFixture>) {
  return [
    { id: "before", type: "paragraph", content: "Before" },
    tableFixture(...args),
    { id: "after", type: "paragraph", content: "Outside" },
  ] satisfies (typeof schema.PartialBlock)[];
}

export function emptyCell(type: TableType) {
  const simple = mapTableCell([]);
  return type === "table"
    ? simple
    : {
        ...simple,
        type: "blockTableCell",
        content: [expect.objectContaining({ type: "paragraph", content: [] })],
      };
}
