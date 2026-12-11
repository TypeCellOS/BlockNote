import { defaultBlockSpecs } from "@blocknote/core/blocks";
import {
  blockTable,
  TableBlockSchema,
} from "@blocknote/core/blocks/block-table";
import "@blocknote/core/fonts/inter.css";
import { BlockNoteView } from "@blocknote/mantine";
import "@blocknote/mantine/style.css";
import { useCreateBlockNote } from "@blocknote/react";

const schema = TableBlockSchema.create({
  blockSpecs: { ...defaultBlockSpecs, blockTable },
});

const initialContent: (typeof schema.PartialBlock)[] = [
  {
    type: "paragraph",
    content:
      "Compare inline content in the simple table with editable blocks in the block table. Use Tab or Shift+Tab to move between cells, or drag a column boundary to resize it.",
  },
  {
    type: "heading",
    props: { level: 2 },
    content: "Simple table",
  },
  {
    type: "table",
    content: {
      type: "tableContent",
      columnWidths: [240, 240],
      headerRows: 1,
      rows: [
        { cells: ["Plan", "Progress"] },
        { cells: ["Launch", "Outline ready"] },
      ],
    },
  },
  {
    type: "heading",
    props: { level: 2 },
    content: "Block table",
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
                  type: "paragraph",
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
    content:
      "This paragraph is outside both tables. Hover it to see the ordinary block side menu.",
  },
];

export default function App() {
  const editor = useCreateBlockNote({
    schema,
    initialContent,
    tables: {
      splitCells: true,
      cellBackgroundColor: true,
      cellTextColor: true,
      headers: true,
    },
  });
  return <BlockNoteView editor={editor} />;
}
