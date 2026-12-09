import { describe, expect } from "vite-plus/test";

import type { SetupEditor } from "../../../../tests/src/commands/browser/setupEditor.js";
import { selectionPart } from "./selection.js";

// The data part that has the selection of the user, for the agent of the
// markdown tools. The markdown of a block needs a DOM, thus this is a
// browser test. The text that the model gets for the part is a test of
// `definitions/requestData.test.ts`. The sequence of the parts of a request
// is a test of `send` of the extension
// (`client/documentAgentExtension.browser.test.ts`).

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
  it("gives a selected text with the markdown of its blocks", async ({
    setupEditor,
  }) => {
    const { editor, title, paragraph } = await titleAndParagraph(setupEditor);

    const selected = selectionPart(editor, {
      type: "text",
      text: "Title\nOn",
      blocks: [title, paragraph],
    });

    expect(selected).toEqual({
      type: "data-selection",
      data: {
        type: "text",
        text: "Title\nOn",
        markdown: "# Title\n\nOne two.",
      },
    });
  });

  it("gives the markdown of the block of the cursor, and its text before the cursor", async ({
    setupEditor,
  }) => {
    const { editor, paragraph } = await titleAndParagraph(setupEditor);

    const cursor = selectionPart(editor, {
      type: "cursor",
      block: paragraph,
      textBefore: "One",
    });

    expect(cursor).toEqual({
      type: "data-selection",
      data: { type: "cursor", markdown: "One two.", textBefore: "One" },
    });
  });
});
