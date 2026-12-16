import { TextSelection } from "prosemirror-state";
import { expect } from "vite-plus/test";
import { blockTable } from "../../../../blocks/block-table.js";
import { BlockNoteSchema } from "../../../../blocks/BlockNoteSchema.js";

const schema = BlockNoteSchema.create()
  .except({ blockSpecs: ["table"] })
  .extend({ blockSpecs: { blockTable } });
const initialContent: (typeof schema.PartialBlock)[] = [
  {
    id: "parent",
    children: [
      { id: "before", content: "Before" },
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
                  content: [{ id: "left", content: "Left" }],
                },
                {
                  type: "blockTableCell",
                  content: [
                    { id: "before-inner" },
                    {
                      id: "inner",
                      type: "blockTable",
                      content: {
                        type: "blockTableContent",
                        rows: [
                          {
                            cells: [
                              {
                                type: "blockTableCell",
                                content: [
                                  { id: "a", content: "A" },
                                  { id: "b", content: "B" },
                                ],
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
          ],
        },
      },
    ],
  },
];

it("indents and outdents inside the nearest table cell only", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({ schema, initialContent });
  const before = editor.document;

  editor.setTextCursorPosition("b");
  expect(editor.canNestBlock()).toBe(true);
  editor.nestBlock();
  expect(editor.getParentBlock("b")?.id).toBe("a");
  expect(editor.getTextCursorPosition().block.id).toBe("b");

  expect(editor.canUnnestBlock()).toBe(true);
  editor.unnestBlock();
  expect(editor.document).toEqual(before);
  expect(editor.getTextCursorPosition().block.id).toBe("b");

  editor.setTextCursorPosition("a");
  expect(editor.canNestBlock()).toBe(false);
  expect(editor.canUnnestBlock()).toBe(false);
  editor.nestBlock();
  editor.unnestBlock();
  expect(editor.document).toEqual(before);
});

it.for(["before-inner", "a"])(
  "does not nest or unnest an enclosing block for a range from left to %s",
  async (end, { setupEditor }) => {
    const { editor } = await setupEditor({ schema, initialContent });
    const before = editor.document;
    const range = editor.transact((tr) => {
      editor.setTextCursorPosition("left");
      const from = tr.selection.from;
      editor.setTextCursorPosition(end, "end");
      const selection = TextSelection.create(tr.doc, from, tr.selection.to);
      tr.setSelection(selection);
      return selection;
    });

    const selection = editor.transact((tr) => tr.selection);
    expect(selection).toBeInstanceOf(TextSelection);
    expect(selection.eq(range)).toBe(true);
    expect(editor.canNestBlock()).toBe(false);
    expect(editor.canUnnestBlock()).toBe(false);
    editor.nestBlock();
    editor.unnestBlock();
    expect(editor.document).toEqual(before);
  },
);
