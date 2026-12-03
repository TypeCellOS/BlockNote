import { expect } from "vite-plus/test";
import type {} from "../../../../../tests/vitestSetup.node-fixtures.js";
import { blockTable, TableBlockSchema } from "../../blocks/block-table.js";
import { defaultBlockSpecs } from "../../blocks/defaultBlocks.js";

const schema = TableBlockSchema.create({
  blockSpecs: { ...defaultBlockSpecs, blockTable },
});
const initialContent: (typeof schema.PartialBlock)[] = [
  {
    id: "simple",
    type: "table",
    content: { type: "tableContent", rows: [{ cells: ["Inline"] }] },
    children: [{ id: "simple-child" }],
  },
  {
    id: "table",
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
                  id: "first",
                  children: [{ id: "child-a" }, { id: "child-b" }],
                },
                {
                  id: "nested",
                  type: "blockTable",
                  content: {
                    type: "blockTableContent",
                    rows: [
                      {
                        cells: [
                          {
                            type: "blockTableCell",
                            content: [{ id: "inner-a" }, { id: "inner-b" }],
                          },
                        ],
                      },
                    ],
                  },
                  children: [{ id: "nested-child" }],
                },
              ],
            },
            { type: "blockTableCell", content: [{ id: "second-cell" }] },
          ],
        },
        {
          cells: [
            {
              type: "blockTableCell",
              props: { colspan: 2 },
              content: [{ id: "second-row" }],
            },
          ],
        },
      ],
    },
    children: [{ id: "table-child-a" }, { id: "table-child-b" }],
  },
];

it("keeps cell siblings local and exposes only ordinary parents", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({ schema, initialContent });

  for (const [id, parent, prev, next] of [
    ["first", undefined, undefined, "nested"],
    ["nested", undefined, "first", undefined],
    ["second-cell", undefined, undefined, undefined],
    ["inner-a", undefined, undefined, "inner-b"],
    ["inner-b", undefined, "inner-a", undefined],
    ["child-a", "first", undefined, "child-b"],
    ["nested-child", "nested", undefined, undefined],
    ["table-child-b", "table", "table-child-a", undefined],
    ["simple-child", "simple", undefined, undefined],
    ["table", undefined, "simple", undefined],
  ] as const) {
    expect(editor.getBlock(id)?.id).toBe(id);
    expect(editor.getParentBlock(id)?.id, `${id} parent`).toBe(parent);
    expect(editor.getPrevBlock(id)?.id, `${id} previous sibling`).toBe(prev);
    expect(editor.getNextBlock(id)?.id, `${id} next sibling`).toBe(next);
  }
});

it.for([
  {
    reverse: false,
    expected: [
      "simple",
      "simple-child",
      "table",
      "first",
      "child-a",
      "child-b",
      "nested",
      "inner-a",
      "inner-b",
      "nested-child",
      "second-cell",
      "second-row",
      "table-child-a",
      "table-child-b",
    ],
  },
  {
    reverse: true,
    expected: [
      "table",
      "nested",
      "inner-b",
      "inner-a",
      "nested-child",
      "first",
      "child-b",
      "child-a",
      "second-cell",
      "second-row",
      "table-child-b",
      "table-child-a",
      "simple",
      "simple-child",
    ],
  },
])(
  "traverses each block once (reverse = $reverse)",
  async ({ reverse, expected }, { setupEditor }) => {
    const { editor } = await setupEditor({ schema, initialContent });
    const ids: string[] = [];

    editor.forEachBlock((block) => {
      ids.push(block.id);
      return true;
    }, reverse);

    expect(ids).toEqual(expected);
  },
);

it("stops the entire traversal when a callback returns false in a nested table", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({ schema, initialContent });
  const ids: string[] = [];

  editor.forEachBlock((block) => {
    ids.push(block.id);
    return block.id !== "inner-a";
  });

  expect(ids).toEqual([
    "simple",
    "simple-child",
    "table",
    "first",
    "child-a",
    "child-b",
    "nested",
    "inner-a",
  ]);
});
