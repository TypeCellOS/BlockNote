import { describe, expect } from "vite-plus/test";

import type { SetupEditor } from "../../../../tests/src/commands/browser/setupEditor.js";
import { markdownToolkitImplementation } from "../markdown/index.js";
import { testDocument } from "../testUtil.js";
import { textAnswer } from "../testUtilChat.js";
import { DocumentAgentExtension } from "../testUtilDisplay.js";
import { edit, reviewerOf } from "../testUtilReview.js";
import { DocumentAgentAreaMark } from "./areaMark.js";

// The text of the changes of each area of the display, in a mounted
// editor. The tests use the proposal mode, on each of its two displays (see
// `testUtilDisplay.ts`). The Yjs 14 mode: see `y/suggestions.browser.test.ts`.

/** The texts of the areas of the display of the changes of the model `answers`. */
async function textsAfter(
  setupEditor: SetupEditor,
  answers: ReturnType<typeof textAnswer>[],
) {
  const { editor } = await setupEditor({
    mountType: "dom",
    initialContent: testDocument,
    trailingBlock: false,
    extensions: [
      DocumentAgentExtension({ toolkit: markdownToolkitImplementation }),
    ],
  });
  const { agent, chat } = reviewerOf(editor, answers);
  await agent.send(chat, { text: "Change the document." });
  const areaMark = editor.getExtension(DocumentAgentAreaMark);
  if (areaMark === undefined) {
    throw new Error("The document agent extension did not add the area mark");
  }
  return areaMark.textsOf();
}

describe("textsOfAreas", () => {
  it("gives the full words of a change of a part of a word, in the new text and in the old text", async ({
    setupEditor,
  }) => {
    const texts = await textsAfter(setupEditor, [
      edit("Title", "New title", "A clearer title."),
      edit("Second paragraph.", "Second text.", "A shorter text."),
      textAnswer("Done."),
    ]);

    expect(Object.fromEntries(texts)).toEqual({
      1: { inserted: "New title", removed: "Title" },
      2: { inserted: "text.", removed: "paragraph." },
    });
  });

  it("gives a removed word without the word after it: a run that ends with a space does not grow", async ({
    setupEditor,
  }) => {
    const texts = await textsAfter(setupEditor, [
      edit("Second paragraph.", "paragraph.", "A shorter text."),
      textAnswer("Done."),
    ]);

    expect(Object.fromEntries(texts)).toEqual({
      1: { inserted: "", removed: "Second" },
    });
  });

  it("gives the full text of a new block", async ({ setupEditor }) => {
    const texts = await textsAfter(setupEditor, [
      edit(
        "Second paragraph.",
        "Second paragraph.\n\nA new paragraph.",
        "One more paragraph.",
      ),
      textAnswer("Done."),
    ]);

    expect(Object.fromEntries(texts)).toEqual({
      1: { inserted: "A new paragraph.", removed: "" },
    });
  });

  it("gives the text of a new block and of its child block with a space between them", async ({
    setupEditor,
  }) => {
    const texts = await textsAfter(setupEditor, [
      edit(
        "Second paragraph.",
        "Second paragraph.\n\n* A new parent.\n  * A new child.",
        "A new list.",
      ),
      textAnswer("Done."),
    ]);

    expect(Object.fromEntries(texts)).toEqual({
      1: { inserted: "A new parent. A new child.", removed: "" },
    });
  });

  it("gives the full text of a removed block", async ({ setupEditor }) => {
    const texts = await textsAfter(setupEditor, [
      edit(
        "First paragraph.\n\nSecond paragraph.",
        "Second paragraph.",
        "One paragraph less.",
      ),
      textAnswer("Done."),
    ]);

    expect(Object.fromEntries(texts)).toEqual({
      1: { inserted: "", removed: "First paragraph." },
    });
  });

  it("gives no text for an area that changes only the type of a block", async ({
    setupEditor,
  }) => {
    const texts = await textsAfter(setupEditor, [
      edit("# Title", "## Title", "A smaller heading."),
      textAnswer("Done."),
    ]);

    expect(texts.size).toBe(0);
  });
});
