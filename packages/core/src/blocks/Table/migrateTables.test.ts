import { assert, expect } from "vite-plus/test";
import type {} from "../../../../../tests/vitestSetup.node-fixtures.js";
import {
  BlockNoteSchema,
  docToBlocks,
  type DefaultInlineContentSchema,
  type DefaultStyleSchema,
} from "../../index.js";
import {
  blockTable,
  migrateTablesToBlockTables,
  migrateProseMirrorTablesToBlockTables,
} from "../block-table.js";

const schema = BlockNoteSchema.create()
  .except({ blockSpecs: ["table"] })
  .extend({ blockSpecs: { blockTable } });

it("rewrites nested tables in saved blocks, including inside existing block tables", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    schema: BlockNoteSchema.create().extend({ blockSpecs: { blockTable } }),
    initialContent: [
      {
        id: "outer",
        type: "blockTable",
        content: {
          type: "blockTableContent",
          rows: [
            {
              cells: [
                {
                  type: "blockTableCell",
                  content: [
                    {
                      id: "parent",
                      type: "paragraph",
                      children: [
                        {
                          id: "inner",
                          type: "table",
                          content: {
                            type: "tableContent",
                            columnWidths: [100, 150],
                            headerRows: 1,
                            rows: [
                              {
                                cells: [
                                  {
                                    type: "tableCell",
                                    props: {
                                      colspan: 2,
                                      backgroundColor: "yellow",
                                    },
                                    content: [
                                      {
                                        type: "text",
                                        text: "Title",
                                        styles: { bold: true },
                                      },
                                    ],
                                  },
                                ],
                              },
                              { cells: ["Body", ""] },
                            ],
                          },
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      },
    ],
  });
  const original = editor.document;
  const migrated = migrateTablesToBlockTables(original);
  expect(editor.getBlock("inner")?.type).toBe("table");
  expect(migrateTablesToBlockTables(migrated)).toEqual(migrated);
  const { editor: restored } = await setupEditor({
    schema,
    initialContent: migrated,
  });
  expect(restored.document).toEqual(migrated);
  const table = restored.getBlock("inner");
  assert(table?.type === "blockTable");
  expect(table.content).toMatchObject({
    headerRows: 1,
    columnWidths: [100, 150],
  });
  const [title, body, empty] = table.content.rows.flatMap((row) => row.cells);
  expect(title.props).toMatchObject({ colspan: 2, backgroundColor: "yellow" });
  expect(title.content[0].content).toEqual([
    { type: "text", text: "Title", styles: { bold: true } },
  ]);
  expect(body.content[0].content).toMatchObject([{ text: "Body" }]);
  expect(empty.content[0]).toMatchObject({ type: "paragraph", content: [] });
  expect(
    new Set([title, body, empty].map((cell) => cell.content[0].id)).size,
  ).toBe(3);
});

it("preserves separate paragraphs and marks from a merged ProseMirror header", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({ schema });
  const header = {
    type: "tableHeader",
    attrs: { colspan: 2, colwidth: [100, 150] },
    content: [
      {
        type: "tableParagraph",
        content: [{ type: "text", text: "First", marks: [{ type: "bold" }] }],
      },
      { type: "tableParagraph" },
      { type: "tableParagraph", content: [{ type: "text", text: "Last" }] },
    ],
  };
  const table = {
    type: "table",
    content: [{ type: "tableRow", content: [header] }],
  };
  const saved = {
    type: "doc",
    content: [
      {
        type: "blockGroup",
        content: [
          { type: "blockContainer", attrs: { id: "tbl" }, content: [table] },
        ],
      },
    ],
  };
  const migrated = migrateProseMirrorTablesToBlockTables(saved);
  expect(table.type).toBe("table");
  expect(migrateProseMirrorTablesToBlockTables(migrated)).toEqual(migrated);
  const doc = editor.pmSchema.nodeFromJSON(migrated);
  doc.check();
  const [block] = docToBlocks<
    typeof schema.blockSchema,
    DefaultInlineContentSchema,
    DefaultStyleSchema
  >(doc);
  assert(block.type === "blockTable");
  expect(block.id).toBe("tbl");
  expect(block.content).toMatchObject({
    headerRows: 1,
    columnWidths: [100, 150],
  });
  expect(
    block.content.rows[0].cells[0].content.map((p) => p.content),
  ).toMatchObject([
    [{ text: "First", styles: { bold: true } }],
    [],
    [{ text: "Last" }],
  ]);
});
