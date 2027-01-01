import { Transform } from "prosemirror-transform";
import { assert, expect } from "vite-plus/test";
import type {} from "../../../../../tests/vitestSetup.node-fixtures.js";
import { nodeToBlock } from "../../api/nodeConversions/nodeToBlock.js";
import { getNodeById } from "../../api/nodeUtil.js";
import { BlockNoteSchema } from "../../index.js";
import { blockTable } from "../block-table.js";
import { normalizeImportedTables } from "./normalizeImportedTables.js";

it("repairs a blank legacy cell body before converting an imported table", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    schema: BlockNoteSchema.create().extend({ blockSpecs: { blockTable } }),
    initialContent: [
      {
        id: "blocks",
        type: "blockTable",
        content: {
          type: "blockTableContent",
          headerRows: 1,
          rows: [
            {
              cells: [
                { type: "blockTableCell", props: { backgroundColor: "red" } },
              ],
            },
          ],
        },
      },
    ],
  });
  const imported = editor.transact(({ doc }) => {
    const table = getNodeById("blocks", doc);
    assert(table);
    const cell = table.node.child(0).child(0).child(0);
    const body = table.posBeforeNode + 4;
    return new Transform(doc).replaceWith(
      body,
      body + cell.child(0).nodeSize,
      editor.pmSchema.nodes.tableParagraph.create(),
    ).doc;
  });

  const normalized = normalizeImportedTables(imported);
  const table = nodeToBlock(normalized.child(0).child(0), normalized);
  expect(table).toMatchObject({
    id: "blocks",
    type: "blockTable",
    content: {
      type: "blockTableContent",
      columnWidths: [undefined],
      headerCols: 1,
      headerRows: 1,
      rows: [
        {
          cells: [
            {
              type: "blockTableCell",
              props: { backgroundColor: "red" },
              content: [
                {
                  id: expect.stringMatching(/.+/),
                  type: "paragraph",
                  content: [],
                },
              ],
            },
          ],
        },
      ],
    },
  });
});

it.for([
  ["simple", "tableParagraph"],
  ["block", "blockTableCellContent"],
] as const)(
  "%s-only schema uses its family's default PM cell body",
  async ([family, body], { setupEditor }) => {
    const { editor } =
      family === "simple"
        ? await setupEditor()
        : await setupEditor({
            schema: BlockNoteSchema.create()
              .except({ blockSpecs: ["table"] })
              .extend({ blockSpecs: { blockTable } }),
          });
    const cell = editor.pmSchema.nodes.tableCell.createAndFill();
    expect(cell?.firstChild?.type.name).toBe(body);
  },
);
