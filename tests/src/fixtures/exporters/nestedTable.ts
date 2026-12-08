import type {
  DefaultBlockSchema,
  DefaultInlineContentSchema,
  DefaultStyleSchema,
  PartialBlock,
  PartialBlockTableContent,
} from "@blocknote/core";
import type { blockTable } from "@blocknote/core/blocks/block-table";

type RichTableContent = PartialBlockTableContent<
  DefaultBlockSchema & { blockTable: typeof blockTable.config },
  DefaultInlineContentSchema,
  DefaultStyleSchema
>;

export function nestedTable(
  nestedRichBlock: PartialBlock,
  ...additionalRows: RichTableContent["rows"]
): { type: "blockTable"; content: RichTableContent } {
  return {
    type: "blockTable",
    content: {
      type: "blockTableContent",
      headerRows: 1,
      headerCols: 1,
      columnWidths: [90, undefined, 120],
      rows: [
        {
          cells: [
            {
              type: "blockTableCell",
              props: {
                rowspan: 2,
                colspan: 2,
                backgroundColor: "yellow",
                textColor: "red",
                textAlignment: "center",
              },
              content: [{ type: "paragraph", content: "Heading" }],
            },
            {
              type: "blockTableCell",
              content: [
                {
                  type: "numberedListItem",
                  props: { start: 5 },
                  content: "Five",
                },
                { type: "numberedListItem", content: "Six" },
              ],
            },
          ],
        },
        {
          cells: [
            {
              type: "blockTableCell",
              content: [
                { type: "numberedListItem", content: "One" },
                { type: "quote", content: "Custom quote" },
                {
                  type: "table",
                  content: {
                    type: "tableContent",
                    rows: [{ cells: ["Nested simple"] }],
                  },
                },
                {
                  type: "blockTable",
                  content: {
                    type: "blockTableContent",
                    rows: [
                      {
                        cells: [
                          {
                            type: "blockTableCell",
                            content: [nestedRichBlock],
                          },
                        ],
                      },
                    ],
                  },
                },
              ],
            },
          ],
        },
        ...additionalRows,
      ],
    },
  };
}
