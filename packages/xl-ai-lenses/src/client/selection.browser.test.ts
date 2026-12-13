import type { BlockNoteEditor, PartialBlock } from "@blocknote/core";
import { describe, expect } from "vite-plus/test";

import type { SetupEditor } from "../../../../tests/src/commands/browser/setupEditor.js";
import { markdownToolkitImplementation } from "../markdown/index.js";
import { selectionAfterChange, selectionPart } from "./selection.js";

// The selection of the user for the agent, and the data part that has it,
// here with the markdown toolkit. The markdown of a block needs a DOM, thus
// this is a browser test. The text that the model gets for the part is a
// test of `markdown/definitions/dataPartText.test.ts`. The sequence of the
// parts of a request is a test of `send` of the extension
// (`client/documentAgentExtension.browser.test.ts`). The selection while
// the editor shows a proposal is a test of `selectionOfDisplay`
// (`client/proposal/display.browser.test.ts`).

/** An editor with a title and a paragraph, and its two blocks. */
async function titleAndParagraph(setupEditor: SetupEditor) {
  const { editor } = await setupEditor({
    mountType: "dom",
    initialContent: [
      { type: "heading", content: "Title" },
      { type: "paragraph", content: "One two." },
    ],
    trailingBlock: false,
  });
  const [title, paragraph] = editor.document;
  return { editor, title, paragraph };
}

describe("selectionPart", () => {
  it("gives a selected text with its blocks in the format of the toolkit", async ({
    setupEditor,
  }) => {
    const { editor, title, paragraph } = await titleAndParagraph(setupEditor);

    const selected = selectionPart(markdownToolkitImplementation, editor, {
      type: "text",
      text: "Title\nOn",
      blocks: [title, paragraph],
    });

    expect(selected).toEqual({
      type: "data-selection",
      data: {
        type: "text",
        text: "Title\nOn",
        source: "# Title\n\nOne two.",
      },
    });
  });

  it("gives the block of the cursor in the format of the toolkit, and its text before the cursor", async ({
    setupEditor,
  }) => {
    const { editor, paragraph } = await titleAndParagraph(setupEditor);

    const cursor = selectionPart(markdownToolkitImplementation, editor, {
      type: "cursor",
      block: paragraph,
      textBefore: "One",
    });

    expect(cursor).toEqual({
      type: "data-selection",
      data: { type: "cursor", source: "One two.", textBefore: "One" },
    });
  });

  it("gives the blocks around an empty block of the cursor in the format of the toolkit, and no block for the start or the end of the document", async ({
    setupEditor,
  }) => {
    const { editor, title, paragraph } = await titleAndParagraph(setupEditor);

    const between = selectionPart(markdownToolkitImplementation, editor, {
      type: "emptyBlock",
      before: title,
      after: paragraph,
    });
    const atStart = selectionPart(markdownToolkitImplementation, editor, {
      type: "emptyBlock",
      before: undefined,
      after: title,
    });

    expect(between).toEqual({
      type: "data-selection",
      data: { type: "emptyBlock", before: "# Title", after: "One two." },
    });
    // The chat sends the part as JSON: a side without a block has no field.
    expect(JSON.parse(JSON.stringify(atStart))).toEqual({
      type: "data-selection",
      data: { type: "emptyBlock", after: "# Title" },
    });
  });
});

describe("selectionAfterChange", () => {
  /** An editor with the document, and the cursor at the start of the block with the ID. */
  async function cursorIn(
    setupEditor: SetupEditor,
    initialContent: PartialBlock[],
    id: string,
  ) {
    const { editor } = await setupEditor({
      mountType: false,
      initialContent,
      trailingBlock: false,
    });
    editor.setTextCursorPosition(id, "start");
    return editor;
  }

  /** The selection for the agent, without a change from the document that the editor shows. */
  function selectionOf(editor: BlockNoteEditor<any, any, any>) {
    return selectionAfterChange(editor, editor.prosemirrorState.tr);
  }

  it("gives the blocks around an empty paragraph of the cursor, each without its child blocks", async ({
    setupEditor,
  }) => {
    const editor = await cursorIn(
      setupEditor,
      [
        { id: "title", type: "heading", content: "Title" },
        { id: "empty", type: "paragraph" },
        {
          id: "item",
          type: "bulletListItem",
          content: "Item",
          children: [{ id: "child", type: "paragraph", content: "Child" }],
        },
      ],
      "empty",
    );

    expect(selectionOf(editor)).toEqual({
      type: "emptyBlock",
      before: expect.objectContaining({ id: "title" }),
      after: expect.objectContaining({ id: "item", children: [] }),
    });
  });

  it("skips the other empty blocks, also an empty heading and an empty list item, and gives no block at the start or the end of the document", async ({
    setupEditor,
  }) => {
    const document: PartialBlock[] = [
      { id: "empty1", type: "paragraph" },
      { id: "emptyHeading", type: "heading" },
      { id: "text", type: "paragraph", content: "Text" },
      { id: "emptyItem", type: "bulletListItem" },
      { id: "empty2", type: "paragraph" },
    ];

    const atStart = await cursorIn(setupEditor, document, "emptyHeading");
    const atEnd = await cursorIn(setupEditor, document, "emptyItem");

    expect(selectionOf(atStart)).toEqual({
      type: "emptyBlock",
      before: undefined,
      after: expect.objectContaining({ id: "text" }),
    });
    expect(selectionOf(atEnd)).toEqual({
      type: "emptyBlock",
      before: expect.objectContaining({ id: "text" }),
      after: undefined,
    });
  });

  it("gives the blocks around an empty child block in the order of the document: the parent block, a sibling, or the block after the parent", async ({
    setupEditor,
  }) => {
    const document: PartialBlock[] = [
      {
        id: "item",
        type: "bulletListItem",
        content: "Item",
        children: [
          { id: "firstChild", type: "bulletListItem" },
          { id: "child", type: "bulletListItem", content: "Child" },
          { id: "lastChild", type: "bulletListItem" },
        ],
      },
      { id: "end", type: "paragraph", content: "End" },
    ];

    const first = await cursorIn(setupEditor, document, "firstChild");
    const last = await cursorIn(setupEditor, document, "lastChild");

    expect(selectionOf(first)).toEqual({
      type: "emptyBlock",
      before: expect.objectContaining({ id: "item", children: [] }),
      after: expect.objectContaining({ id: "child" }),
    });
    expect(selectionOf(last)).toEqual({
      type: "emptyBlock",
      before: expect.objectContaining({ id: "child" }),
      after: expect.objectContaining({ id: "end" }),
    });
  });

  it("counts a table, an image and a code block as blocks with content", async ({
    setupEditor,
  }) => {
    const document: PartialBlock[] = [
      {
        id: "table",
        type: "table",
        content: { type: "tableContent", rows: [{ cells: ["A", "B"] }] },
      },
      { id: "empty1", type: "paragraph" },
      {
        id: "image",
        type: "image",
        props: { url: "https://example.com/a.png" },
      },
      { id: "empty2", type: "paragraph" },
      { id: "code", type: "codeBlock", content: "const a = 1;" },
    ];

    const afterTable = await cursorIn(setupEditor, document, "empty1");
    const afterImage = await cursorIn(setupEditor, document, "empty2");

    expect(selectionOf(afterTable)).toEqual({
      type: "emptyBlock",
      before: expect.objectContaining({ id: "table" }),
      after: expect.objectContaining({ id: "image" }),
    });
    expect(selectionOf(afterImage)).toEqual({
      type: "emptyBlock",
      before: expect.objectContaining({ id: "image" }),
      after: expect.objectContaining({ id: "code" }),
    });
  });

  it("gives the block of the cursor and its text before the cursor for a block with text, also at the start of its text", async ({
    setupEditor,
  }) => {
    const editor = await cursorIn(
      setupEditor,
      [
        { id: "empty", type: "paragraph" },
        { id: "text", type: "paragraph", content: "Text" },
      ],
      "text",
    );

    expect(selectionOf(editor)).toEqual({
      type: "cursor",
      block: expect.objectContaining({ id: "text" }),
      textBefore: "",
    });
  });
});
