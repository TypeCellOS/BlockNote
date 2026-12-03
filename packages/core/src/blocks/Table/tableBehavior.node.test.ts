import { assert, expect } from "vite-plus/test";
import type {} from "../../../../../tests/vitestSetup.node-fixtures.js";
import { blockTable, TableBlockSchema } from "../block-table.js";
import { defaultBlockSpecs } from "../defaultBlocks.js";
import { TableBehaviorExtension } from "./TableBehaviorExtension.js";

const schema = TableBlockSchema.create({
  blockSpecs: { ...defaultBlockSpecs, blockTable },
});
const initialContent: (typeof schema.PartialBlock)[] = [
  {
    id: "simple",
    type: "table",
    content: {
      type: "tableContent",
      rows: [{ cells: ["First"] }, { cells: ["Second"] }],
    },
  },
  {
    id: "blocks",
    type: "blockTable",
    content: {
      type: "blockTableContent",
      rows: [
        {
          cells: [{ type: "blockTableCell", content: [{ content: "First" }] }],
        },
        {
          cells: [{ type: "blockTableCell", content: [{ content: "Second" }] }],
        },
      ],
    },
  },
  { id: "caret", type: "paragraph", content: "Keep this caret" },
];

it.for([
  ["table", "simple", "blocks"],
  ["blockTable", "blocks", "simple"],
] as const)(
  "inserts an empty row in the explicit %s without moving the unrelated caret",
  async ([type, id, otherId], { setupEditor }) => {
    const { editor } = await setupEditor({ schema, initialContent });
    const { tableBehavior } = editor.schema.blockSpecs[type].implementation;
    const insertRow = tableBehavior.insertRow({
      id,
      rowIndex: 0,
      side: "after",
    });
    const target = editor.getBlock(id);
    assert(target?.type === type);
    const otherTable = editor.getBlock(otherId);
    editor.setTextCursorPosition("caret", "end");
    editor.isEditable = false;
    const before = editor.prosemirrorState;

    expect(editor.transact(insertRow)).toBe(true);

    const updated = editor.getBlock(id);
    assert(updated?.type === type);
    expect(updated.content.rows).toHaveLength(3);
    expect(updated.content.rows[0]).toEqual(target.content.rows[0]);
    expect(updated.content.rows[2]).toEqual(target.content.rows[1]);
    const emptyCell =
      type === "table"
        ? { type: "tableCell", content: [] }
        : {
            type: "blockTableCell",
            content: [
              {
                id: expect.stringMatching(/.+/),
                type: "paragraph",
                content: [],
              },
            ],
          };
    expect(updated.content.rows[1]).toMatchObject({ cells: [emptyCell] });
    expect(editor.getBlock(otherId)).toEqual(otherTable);
    expect(editor.getTextCursorPosition().block.id).toBe("caret");
    editor.transact(({ selection }) => {
      expect(selection.empty).toBe(true);
      expect(selection.$head.parentOffset).toBe(
        before.selection.$head.parentOffset,
      );
    });
  },
);

it("returns false for missing and stale table IDs without changing state", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({ schema, initialContent });
  const { tableBehavior } = editor.schema.blockSpecs.table.implementation;
  const missing = tableBehavior.insertRow({
    id: "missing",
    rowIndex: 0,
    side: "after",
  });
  const stale = tableBehavior.insertRow({
    id: "simple",
    rowIndex: 0,
    side: "after",
  });
  editor.removeBlocks(["simple"]);
  const before = editor.prosemirrorState;

  for (const insertRow of [missing, stale]) {
    expect(editor.transact(insertRow)).toBe(false);
  }
  expect(editor.prosemirrorState).toBe(before);
});

it("inserts a row in a block table added earlier in the same transaction", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({ schema, initialContent });
  const extension = editor.getExtension(TableBehaviorExtension);
  assert(extension);

  editor.transact(() => {
    editor.insertBlocks(
      [
        {
          id: "new-table",
          type: "blockTable",
          content: {
            type: "blockTableContent",
            rows: [{ cells: [{ type: "blockTableCell" }] }],
          },
        },
      ],
      "simple",
      "before",
    );
    expect(
      extension.insertRow({ id: "new-table", rowIndex: 0, side: "after" }),
    ).toBe(true);
  });

  const table = editor.getBlock("new-table");
  assert(table?.type === "blockTable");
  expect(table.content.rows).toHaveLength(2);
});

it("rejects out-of-range rows and targets outside the behavior's table family", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({ schema, initialContent });
  const { tableBehavior } = editor.schema.blockSpecs.table.implementation;
  const before = editor.prosemirrorState;
  for (const [id, rowIndex] of [
    ["simple", 2],
    ["blocks", 0],
    ["caret", 0],
  ] as const) {
    const insertRow = tableBehavior.insertRow({ id, rowIndex, side: "after" });
    expect(editor.transact(insertRow)).toBe(false);
  }
  expect(editor.prosemirrorState).toBe(before);
});

it("creates addressable paragraphs when inserting the first row in a block-only schema", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    schema: TableBlockSchema.create(),
    initialContent: [
      {
        id: "blocks",
        type: "blockTable",
        content: {
          type: "blockTableContent",
          rows: [
            { cells: [{ type: "blockTableCell", props: { colspan: 2 } }] },
          ],
        },
      },
    ],
  });
  const { tableBehavior } = editor.schema.blockSpecs.blockTable.implementation;

  const insertRow = tableBehavior.insertRow({
    id: "blocks",
    rowIndex: 0,
    side: "before",
  });
  expect(editor.transact(insertRow)).toBe(true);

  const table = editor.getBlock("blocks");
  assert(table?.type === "blockTable");
  const paragraphs = table.content.rows[0].cells.map((cell) => cell.content[0]);
  expect(new Set(paragraphs.map(({ id }) => id)).size).toBe(2);
  for (const paragraph of paragraphs) {
    expect(editor.getBlock(paragraph.id)).toMatchObject({
      type: "paragraph",
      content: [],
    });
  }
});
