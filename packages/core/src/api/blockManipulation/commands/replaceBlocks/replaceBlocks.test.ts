import { describe, expect } from "vite-plus/test";

import { testDocument } from "../../setupTestEnv.js";
import { updateBlock } from "../updateBlock/updateBlock.js";
import { removeAndInsertBlocks } from "./replaceBlocks.js";
import { BlockNoteEditor } from "../../../../editor/BlockNoteEditor.js";
import { PartialBlock } from "../../../../blocks/defaultBlocks.js";
import { BlockIdentifier } from "../../../../schema/index.js";

let editor: BlockNoteEditor;
it.beforeEach(async ({ setupEditor }) => {
  ({ editor } = await setupEditor({ initialContent: testDocument }));
});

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
