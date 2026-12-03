import { TableBlockSchema } from "@blocknote/core/blocks/block-table";
import { assert, expect } from "vite-plus/test";

import { withMultiColumn } from "../blocks/schema.js";

it("preserves a column list inside a block table cell", async ({
  setupEditor,
}) => {
  const schema = withMultiColumn(TableBlockSchema.create());
  const columns = {
    type: "columnList",
    children: [
      { type: "column", children: [{ type: "heading", content: "Left" }] },
      { type: "column", children: [{ type: "paragraph", content: "Right" }] },
    ],
  } satisfies typeof schema.PartialBlock;
  const { editor } = await setupEditor({
    schema,
    initialContent: [
      {
        type: "blockTable",
        content: {
          type: "blockTableContent",
          rows: [{ cells: [{ type: "blockTableCell", content: [columns] }] }],
        },
      },
    ],
  });

  const [table] = editor.document;
  assert(table.type === "blockTable");
  expect(table.content.rows[0].cells[0].content).toMatchObject([
    {
      type: "columnList",
      children: [
        { type: "column", children: [{ type: "heading" }] },
        { type: "column", children: [{ type: "paragraph" }] },
      ],
    },
  ]);
});
