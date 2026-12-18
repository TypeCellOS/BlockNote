import { blockTable } from "@blocknote/core/blocks/block-table";
import { BlockNoteSchema } from "@blocknote/core";
import "@blocknote/core/fonts/inter.css";
import { BlockNoteView } from "@blocknote/mantine";
import "@blocknote/mantine/style.css";
import { useCreateBlockNote } from "@blocknote/react";

const schema = BlockNoteSchema.create()
  .except({ blockSpecs: ["table"] })
  .extend({ blockSpecs: { blockTable } });

const initialContent: (typeof schema.PartialBlock)[] = [
  {
    type: "heading",
    props: { level: 2 },
    content: "Photo review",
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
              content: [{ type: "paragraph", content: "Photo" }],
            },
            {
              type: "blockTableCell",
              content: [{ type: "paragraph", content: "Review notes" }],
            },
          ],
        },
        {
          cells: [
            {
              type: "blockTableCell",
              content: [
                {
                  type: "image",
                  props: {
                    url: "https://images.unsplash.com/photo-1470770841072-f978cf4d019e?w=480&h=300&fit=crop",
                    name: "Mountain lake",
                    previewWidth: 200,
                  },
                },
                { type: "paragraph", content: "Mountain lake" },
              ],
            },
            {
              type: "blockTableCell",
              content: [
                { type: "paragraph", content: "Use for the cover." },
                {
                  type: "checkListItem",
                  props: { checked: true },
                  content: "Crop approved",
                },
              ],
            },
          ],
        },
        {
          cells: [
            {
              type: "blockTableCell",
              content: [
                {
                  type: "image",
                  props: {
                    url: "https://images.unsplash.com/photo-1441974231531-c6227db76b6e?w=480&h=300&fit=crop",
                    name: "Sunlight through trees",
                    previewWidth: 200,
                  },
                },
                { type: "paragraph", content: "Forest trail" },
              ],
            },
            {
              type: "blockTableCell",
              content: [
                { type: "paragraph", content: "Brighten the shadows." },
                { type: "checkListItem", content: "Edits approved" },
              ],
            },
          ],
        },
      ],
    },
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
