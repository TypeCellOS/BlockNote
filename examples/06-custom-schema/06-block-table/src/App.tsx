import { TableBlockSchema } from "@blocknote/core/blocks/block-table";
import "@blocknote/core/fonts/inter.css";
import { BlockNoteView } from "@blocknote/mantine";
import "@blocknote/mantine/style.css";
import { useCreateBlockNote } from "@blocknote/react";

const schema = TableBlockSchema.create();

const initialContent: (typeof schema.PartialBlock)[] = [
  {
    type: "paragraph",
    content:
      "Edit any cell, use Tab or Shift+Tab to move between cells, or drag the border between columns to resize them.",
  },
  {
    type: "blockTable",
    content: {
      type: "blockTableContent",
      columnWidths: [240, 240],
      headerRows: 1,
      rows: [
        {
          cells: [
            {
              type: "blockTableCell",
              content: [{ type: "paragraph", content: "Plan" }],
            },
            {
              type: "blockTableCell",
              content: [{ type: "paragraph", content: "Progress" }],
            },
          ],
        },
        {
          cells: [
            {
              type: "blockTableCell",
              content: [
                {
                  type: "heading",
                  props: { level: 3 },
                  content: "Launch",
                },
                {
                  type: "bulletListItem",
                  content: "Draft the announcement",
                },
                { type: "bulletListItem", content: "Pick a launch date" },
              ],
            },
            {
              type: "blockTableCell",
              content: [
                {
                  type: "checkListItem",
                  props: { checked: true },
                  content: "Outline ready",
                },
                { type: "checkListItem", content: "Copy reviewed" },
              ],
            },
          ],
        },
      ],
    },
  },
  {
    type: "paragraph",
    content: "This paragraph is outside the table.",
  },
];

export default function App() {
  const editor = useCreateBlockNote({ schema, initialContent });
  return <BlockNoteView editor={editor} />;
}
