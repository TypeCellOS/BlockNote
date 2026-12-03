import { assert, describe, expect } from "vite-plus/test";

import {
  blockTable,
  TableBlockSchema,
} from "../../../../blocks/block-table.js";
import { createBlockSpec } from "../../../../schema/blocks/createSpec.js";
import { getNodeById } from "../../../nodeUtil.js";
import { layoutSchema } from "../../layoutBlocks/layoutBlocks.fixture.js";
import { testDocument } from "../../setupTestEnv.js";
import { moveSelectedBlocksAndSelection } from "../moveBlocks/moveBlocks.js";
import { updateBlock } from "../updateBlock/updateBlock.js";
import { removeAndInsertBlocks } from "./replaceBlocks.js";
import { BlockNoteEditor } from "../../../../editor/BlockNoteEditor.js";
import { PartialBlock } from "../../../../blocks/defaultBlocks.js";
import { BlockIdentifier } from "../../../../schema/index.js";

let editor: BlockNoteEditor;

function getEditor() {
  return editor;
}

function replaceBlocks(
  editor: BlockNoteEditor,
  blocksToRemove: BlockIdentifier[],
  blocksToInsert: PartialBlock<any, any, any>[],
) {
  return editor.transact((tr) =>
    removeAndInsertBlocks(tr, blocksToRemove, blocksToInsert),
  );
}

describe("Test replaceBlocks", () => {
  it.beforeEach(async ({ setupEditor }) => {
    ({ editor } = await setupEditor({ initialContent: testDocument }));
  });

  it("Remove single block", () => {
    replaceBlocks(getEditor(), ["paragraph-0"], []);

    expect(getEditor().document).toMatchSnapshot();
  });

  it("Remove multiple consecutive blocks", () => {
    replaceBlocks(
      getEditor(),
      ["paragraph-0", "paragraph-1", "paragraph-with-children"],
      [],
    );

    expect(getEditor().document).toMatchSnapshot();
  });

  it("Remove multiple non-consecutive blocks", () => {
    replaceBlocks(
      getEditor(),
      ["paragraph-0", "table-0", "heading-with-everything"],
      [],
    );

    expect(getEditor().document).toMatchSnapshot();
  });

  it("Replace single block with single basic", () => {
    replaceBlocks(getEditor(), ["paragraph-0"], [{ type: "paragraph" }]);

    expect(getEditor().document).toMatchSnapshot();
  });

  it("Replace multiple consecutive blocks with single basic", () => {
    replaceBlocks(
      getEditor(),
      ["paragraph-0", "paragraph-1", "paragraph-with-children"],
      [{ type: "paragraph" }],
    );

    expect(getEditor().document).toMatchSnapshot();
  });

  it("Replace multiple non-consecutive blocks with single basic", () => {
    replaceBlocks(
      getEditor(),
      ["paragraph-0", "table-0", "heading-with-everything"],
      [{ type: "paragraph" }],
    );

    expect(getEditor().document).toMatchSnapshot();
  });

  it("Replace single block with multiple", () => {
    replaceBlocks(
      getEditor(),
      ["paragraph-0"],
      [
        { type: "paragraph", content: "Inserted paragraph 1" },
        { type: "paragraph", content: "Inserted paragraph 2" },
        { type: "paragraph", content: "Inserted paragraph 3" },
      ],
    );

    expect(getEditor().document).toMatchSnapshot();
  });

  it("Replace multiple consecutive blocks with multiple", () => {
    replaceBlocks(
      getEditor(),
      ["paragraph-0", "paragraph-1", "paragraph-with-children"],
      [
        { type: "paragraph", content: "Inserted paragraph 1" },
        { type: "paragraph", content: "Inserted paragraph 2" },
        { type: "paragraph", content: "Inserted paragraph 3" },
      ],
    );

    expect(getEditor().document).toMatchSnapshot();
  });

  it("Replace multiple non-consecutive blocks with multiple", () => {
    replaceBlocks(
      getEditor(),
      ["paragraph-0", "table-0", "heading-with-everything"],
      [
        { type: "paragraph", content: "Inserted paragraph 1" },
        { type: "paragraph", content: "Inserted paragraph 2" },
        { type: "paragraph", content: "Inserted paragraph 3" },
      ],
    );

    expect(getEditor().document).toMatchSnapshot();
  });

  it("Replace single block with single complex", () => {
    replaceBlocks(
      getEditor(),
      ["paragraph-0"],
      [
        {
          id: "inserted-heading-with-everything",
          type: "heading",
          props: {
            backgroundColor: "red",
            level: 2,
            textAlignment: "center",
            textColor: "red",
          },
          content: [
            { type: "text", text: "Heading", styles: { bold: true } },
            { type: "text", text: " with styled ", styles: {} },
            { type: "text", text: "content", styles: { italic: true } },
          ],
          children: [
            {
              id: "inserted-nested-paragraph-2",
              type: "paragraph",
              content: "Nested Paragraph 2",
              children: [
                {
                  id: "inserted-double-nested-paragraph-2",
                  type: "paragraph",
                  content: "Double Nested Paragraph 2",
                },
              ],
            },
          ],
        },
      ],
    );

    expect(getEditor().document).toMatchSnapshot();
  });

  it("Replace multiple consecutive blocks with single complex", () => {
    replaceBlocks(
      getEditor(),
      ["paragraph-0", "paragraph-1", "paragraph-with-children"],
      [
        {
          id: "inserted-heading-with-everything",
          type: "heading",
          props: {
            backgroundColor: "red",
            level: 2,
            textAlignment: "center",
            textColor: "red",
          },
          content: [
            { type: "text", text: "Heading", styles: { bold: true } },
            { type: "text", text: " with styled ", styles: {} },
            { type: "text", text: "content", styles: { italic: true } },
          ],
          children: [
            {
              id: "inserted-nested-paragraph-2",
              type: "paragraph",
              content: "Nested Paragraph 2",
              children: [
                {
                  id: "inserted-double-nested-paragraph-2",
                  type: "paragraph",
                  content: "Double Nested Paragraph 2",
                },
              ],
            },
          ],
        },
      ],
    );

    expect(getEditor().document).toMatchSnapshot();
  });

  it("Replace multiple non-consecutive blocks with single complex", () => {
    replaceBlocks(
      getEditor(),
      ["paragraph-0", "table-0", "heading-with-everything"],
      [
        {
          id: "inserted-heading-with-everything",
          type: "heading",
          props: {
            backgroundColor: "red",
            level: 2,
            textAlignment: "center",
            textColor: "red",
          },
          content: [
            { type: "text", text: "Heading", styles: { bold: true } },
            { type: "text", text: " with styled ", styles: {} },
            { type: "text", text: "content", styles: { italic: true } },
          ],
          children: [
            {
              id: "inserted-nested-paragraph-2",
              type: "paragraph",
              content: "Nested Paragraph 2",
              children: [
                {
                  id: "inserted-double-nested-paragraph-2",
                  type: "paragraph",
                  content: "Double Nested Paragraph 2",
                },
              ],
            },
          ],
        },
      ],
    );

    expect(getEditor().document).toMatchSnapshot();
  });
});

// `removeAndInsertBlocks` walks the document while mutating it, so the
// positions it reads go stale as it goes. It corrects for that with
// `tr.mapping.slice(stepsBefore)`, where `stepsBefore` is the step count on
// entry. The slice is what makes the function safe to call on a transaction
// that already carries steps: an unsliced `tr.mapping` would re-apply the
// caller's earlier steps to positions that already account for them, and the
// resulting delete ranges would land on the wrong nodes.
describe("Test replaceBlocks on a transaction that already has steps", () => {
  it.beforeEach(async ({ setupEditor }) => {
    ({ editor } = await setupEditor({ initialContent: testDocument }));
  });

  it("Removes the right blocks across two calls in one transaction", () => {
    const editor = getEditor();
    const before = editor.document;

    editor.transact((tr) => {
      removeAndInsertBlocks(tr, ["paragraph-0"], []);
      removeAndInsertBlocks(tr, ["paragraph-2"], []);
    });

    expect(() => editor.transact((tr) => tr.doc.check())).not.toThrow();
    expect(editor.document).toEqual(
      before.filter(
        (block) => block.id !== "paragraph-0" && block.id !== "paragraph-2",
      ),
    );
  });

  it("Removes the right block after the caller has already updated one", () => {
    const editor = getEditor();
    const before = editor.document;

    editor.transact((tr) => {
      // Changes the size of a block that sits before the one removed below,
      // so the removal's positions are only correct if the earlier step is
      // accounted for exactly once.
      updateBlock(tr, "paragraph-0", {
        type: "heading",
        content: "Updated heading",
      });
      const inserted: PartialBlock<any, any, any>[] = [
        { id: "inserted-paragraph", type: "paragraph", content: "Inserted" },
      ];
      removeAndInsertBlocks(tr, ["paragraph-2"], inserted);
    });

    expect(() => editor.transact((tr) => tr.doc.check())).not.toThrow();

    const updated = editor.getBlock("paragraph-0")!;
    expect(updated.type).toBe("heading");
    expect(updated.content).toEqual([
      { type: "text", text: "Updated heading", styles: {} },
    ]);

    expect(editor.document.map((block) => block.id)).toEqual(
      before.map((block) =>
        block.id === "paragraph-2" ? "inserted-paragraph" : block.id,
      ),
    );
    // Every block the two operations didn't target is left exactly as it was.
    expect(
      editor.document.filter(
        (block) =>
          block.id !== "paragraph-0" && block.id !== "inserted-paragraph",
      ),
    ).toEqual(
      before.filter(
        (block) => block.id !== "paragraph-0" && block.id !== "paragraph-2",
      ),
    );
  });
});

describe("Test replaceBlocks when a block and its descendants are both targeted", () => {
  it.beforeEach(async ({ setupEditor }) => {
    ({ editor } = await setupEditor({ initialContent: testDocument }));
  });

  function topLevelIdsWithout(ids: string[]): string[] {
    return getEditor()
      .document.map((block) => block.id)
      .filter((id) => !ids.includes(id));
  }

  it("Removes a block listed together with its nested child", () => {
    const editor = getEditor();
    const expected = topLevelIdsWithout(["paragraph-with-children"]);

    editor.removeBlocks(["paragraph-with-children", "nested-paragraph-0"]);

    expect(editor.document.map((block) => block.id)).toEqual(expected);
    expect(editor.getBlock("paragraph-with-children")).toBeUndefined();
    expect(editor.getBlock("nested-paragraph-0")).toBeUndefined();
    expect(editor.getBlock("double-nested-paragraph-0")).toBeUndefined();
  });

  it("Removes a nested child listed before its ancestors", () => {
    const editor = getEditor();
    const expected = topLevelIdsWithout(["paragraph-with-children"]);

    editor.removeBlocks([
      "double-nested-paragraph-0",
      "nested-paragraph-0",
      "paragraph-with-children",
    ]);

    expect(editor.document.map((block) => block.id)).toEqual(expected);
  });

  it("Replaces a block and its nested child with new blocks", () => {
    const editor = getEditor();
    const before = editor.document.map((block) => block.id);

    editor.replaceBlocks(
      ["paragraph-with-children", "nested-paragraph-0"],
      [{ id: "replacement", type: "paragraph", content: "Replacement" }],
    );

    expect(editor.document.map((block) => block.id)).toEqual(
      before.map((id) =>
        id === "paragraph-with-children" ? "replacement" : id,
      ),
    );
  });

  it("Inserts the new blocks when the first listed block is a nested child", () => {
    const editor = getEditor();
    const before = editor.document.map((block) => block.id);

    editor.replaceBlocks(
      ["nested-paragraph-0", "paragraph-with-children"],
      [{ id: "replacement", type: "paragraph", content: "Replacement" }],
    );

    expect(editor.document.map((block) => block.id)).toEqual(
      before.map((id) =>
        id === "paragraph-with-children" ? "replacement" : id,
      ),
    );
  });

  it("Leaves the document unchanged when an ID cannot be found", () => {
    const editor = getEditor();
    const before = editor.document;

    expect(() =>
      editor.removeBlocks([
        "paragraph-with-children",
        "nested-paragraph-0",
        "does-not-exist",
      ]),
    ).toThrow(/could not be found in the editor: does-not-exist$/);

    expect(editor.document).toEqual(before);
  });
});

describe("replaceBlocks in block table cells", () => {
  const schema = TableBlockSchema.create();
  function oneRowTable<Cell extends { type: "blockTableCell" }>(
    id: string,
    cells: Cell[],
    headerRows?: number,
  ) {
    return {
      id,
      type: "blockTable" as const,
      content: {
        type: "blockTableContent" as const,
        headerRows,
        rows: [{ cells }],
      },
    };
  }

  const initialContent: (typeof schema.PartialBlock)[] = [
    oneRowTable("outer", [
      {
        type: "blockTableCell",
        content: [
          oneRowTable(
            "inner",
            [
              {
                type: "blockTableCell",
                props: { backgroundColor: "yellow" },
                content: [{ id: "source", content: "Moved text" }],
              },
            ],
            1,
          ),
        ],
      },
      {
        type: "blockTableCell",
        content: [{ id: "a" }, { id: "b", content: "Removed text" }],
      },
    ]),
    { id: "after", content: "After" },
  ];

  it.for(["remove", "move"] as const)(
    "repairs only the emptied inner cell after %s",
    async (operation, { setupEditor }) => {
      const { editor } = await setupEditor({ schema, initialContent });
      const source = editor.getBlock("source");
      const [outer] = editor.document;
      assert(outer.type === "blockTable");

      if (operation === "remove") {
        editor.removeBlocks(["source"]);
        expect(editor.getBlock("source")).toBeUndefined();
      } else {
        editor.setTextCursorPosition("source", "end");
        moveSelectedBlocksAndSelection(editor, "a", "before");
        expect(editor.getTextCursorPosition().block.id).toBe("source");
        expect(editor.transact((tr) => tr.selection.$head.parentOffset)).toBe(
          "Moved text".length,
        );
      }

      const inner = editor.getBlock("inner");
      assert(inner?.type === "blockTable");
      const cell = inner.content.rows[0].cells[0];
      expect(inner.content.headerRows).toBe(1);
      expect(cell.props.backgroundColor).toBe("yellow");
      expect(cell.content).toMatchObject([
        { id: expect.stringMatching(/.+/), type: "paragraph", content: [] },
      ]);
      expect(cell.content[0].id).not.toBe("source");
      expect(editor.getBlock(cell.content[0].id)).toEqual(cell.content[0]);

      const updated = editor.getBlock("outer");
      assert(updated?.type === "blockTable");
      expect(
        updated.content.rows[0].cells.map(({ content }) => content),
      ).toEqual([
        [inner],
        [
          ...(operation === "move" ? [source] : []),
          ...outer.content.rows[0].cells[1].content,
        ],
      ]);
    },
  );

  it("keeps a sole direct cell child in place on Move Up and Move Down", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({ schema, initialContent });
    editor.setTextCursorPosition("source", "end");
    const before = editor.document;
    const selection = editor.transact((tr) => tr.selection);

    editor.moveBlocksUp();
    expect(editor.document).toEqual(before);
    expect(editor.transact((tr) => tr.selection.eq(selection))).toBe(true);

    editor.moveBlocksDown();
    expect(editor.document).toEqual(before);
    expect(editor.transact((tr) => tr.selection.eq(selection))).toBe(true);
  });

  it("repairs a batched removal on the live transaction before dispatch", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      schema,
      initialContent: [...initialContent, { id: "caret", content: "Keep" }],
    });
    editor.setTextCursorPosition("caret", "end");

    const paragraphId = editor.transact((tr) => {
      const initialPosition = tr.selection.head;
      editor.updateBlock("source", {
        content: "A longer edit before the removed blocks",
      });
      const positionBeforeRemoval = tr.selection.head;
      expect(positionBeforeRemoval).toBeGreaterThan(initialPosition);
      const firstRemovalStep = tr.steps.length;
      editor.removeBlocks(["a", "b", "after"]);

      const row = getNodeById("outer", tr.doc)?.node.firstChild?.firstChild;
      const cellBody = row?.lastChild?.firstChild;
      expect(cellBody?.childCount).toBe(1);
      const paragraph = cellBody?.firstChild;
      expect(paragraph?.firstChild?.type.name).toBe("paragraph");
      const id: unknown = paragraph?.attrs.id;
      assert(typeof id === "string" && id.length > 0);
      expect(getNodeById("a", tr.doc)).toBeUndefined();
      expect(getNodeById("b", tr.doc)).toBeUndefined();
      expect(getNodeById("after", tr.doc)).toBeUndefined();
      expect(tr.selection.head).toBe(
        tr.mapping.slice(firstRemovalStep).map(positionBeforeRemoval),
      );
      return id;
    });

    expect(editor.getBlock(paragraphId)?.id).toBe(paragraphId);
    expect(editor.getTextCursorPosition().block.id).toBe("caret");
    expect(editor.transact((tr) => tr.selection.$head.parentOffset)).toBe(4);
  });

  it("keeps a replacement as the only block in the surviving cell", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({ schema, initialContent });

    editor.replaceBlocks(["inner"], [{ id: "replacement", content: "New" }]);
    editor.removeBlocks(["b"]);

    const table = editor.getBlock("outer");
    assert(table?.type === "blockTable");
    expect(
      table.content.rows[0].cells.map(({ content }) =>
        content.map(({ id }) => id),
      ),
    ).toEqual([["replacement"], ["a"]]);
    expect(editor.getBlock("source")).toBeUndefined();
  });

  it("does not leave a cell paragraph behind when its table is removed", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({ schema, initialContent });
    const [, after] = editor.document;

    editor.removeBlocks(["outer"]);

    expect(editor.document).toEqual([after]);
  });

  it("repairs a cell emptied by dissolution of its final layout block", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      schema: layoutSchema.extend({ blockSpecs: { blockTable } }),
      initialContent: [
        oneRowTable("table", [
          {
            type: "blockTableCell",
            content: [
              { id: "box", type: "box" as const, children: [{ id: "child" }] },
            ],
          },
        ]),
      ],
    });

    editor.removeBlocks(["child"]);

    const table = editor.getBlock("table");
    assert(table?.type === "blockTable");
    const { content } = table.content.rows[0].cells[0];
    expect(content).toMatchObject([
      { id: expect.stringMatching(/.+/), type: "paragraph", content: [] },
    ]);
    expect(editor.getBlock(content[0].id)).toEqual(content[0]);
    expect(editor.getBlock("box")).toBeUndefined();
  });

  it.for([1, 2])(
    "repairs a cell when %i surviving panes unwrap to no blocks",
    async (emptyPaneCount, { setupEditor }) => {
      function renderFrame() {
        const dom = document.createElement("div");
        return { dom, slot: dom };
      }

      const panes = createBlockSpec(
        {
          type: "panes" as const,
          propSchema: {},
          content: "none",
          layoutOnly: true,
          children: { allow: ["optionalPane"], min: emptyPaneCount + 1 },
        },
        { renderFrame },
      )();
      const optionalPane = createBlockSpec(
        {
          type: "optionalPane" as const,
          propSchema: {},
          content: "none",
          layoutOnly: true,
          placeable: "namedOnly",
          children: { allow: ["box"], min: 0 },
        },
        { renderFrame },
      )();
      const paneSchema = layoutSchema.extend({
        blockSpecs: { blockTable, panes, optionalPane },
      });
      const paneContent: (typeof paneSchema.PartialBlock)[] = [
        oneRowTable("table", [
          {
            type: "blockTableCell",
            content: [
              {
                id: "panes",
                type: "panes" as const,
                children: [
                  ...Array.from({ length: emptyPaneCount }, (_, index) => ({
                    type: "optionalPane" as const,
                    children: [
                      {
                        id: `leaf-${index}`,
                        type: "box" as const,
                        children: [{ content: "Remove" }],
                      },
                    ],
                  })),
                  {
                    type: "optionalPane" as const,
                    children: [
                      { type: "box" as const, children: [{ content: "" }] },
                    ],
                  },
                ],
              },
            ],
          },
        ]),
      ];
      const { editor } = await setupEditor({
        schema: paneSchema,
        initialContent: paneContent,
      });

      editor.removeBlocks(
        Array.from({ length: emptyPaneCount }, (_, index) => `leaf-${index}`),
      );

      const table = editor.getBlock("table");
      assert(table?.type === "blockTable");
      const { content } = table.content.rows[0].cells[0];
      expect(content).toMatchObject([
        { id: expect.stringMatching(/.+/), type: "paragraph", content: [] },
      ]);
      expect(editor.getBlock(content[0].id)).toEqual(content[0]);
      expect(editor.getBlock("panes")).toBeUndefined();
    },
  );
});
