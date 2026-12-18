import type { BlockNoteEditor } from "@blocknote/core";
import { Selection } from "prosemirror-state";
import { describe, expect } from "vite-plus/test";

import type { SetupEditor } from "../../../../tests/src/commands/browser/setupEditor.js";
import { markdownToolkitImplementation } from "../markdown/index.js";
import { testDocument } from "../testUtil.js";
import { textAnswer } from "../testUtilChat.js";
import { DocumentAgentExtension } from "../testUtilDisplay.js";
import { areasOf, edit, reviewerOf } from "../testUtilReview.js";
import { DocumentAgentAreaMark } from "./areaMark.js";

// The mark of one area in a mounted editor: a decoration on the changes of
// the area, for example while the pointer is on its card. The tests use the
// proposal mode, on each of its two displays (see `testUtilDisplay.ts`). The
// Yjs 14 mode: see `y/suggestions.browser.test.ts`.

/** An editor with a review of the changes of the model `answers`. */
async function review(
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
  const areaMark = editor.getExtension(DocumentAgentAreaMark);
  if (areaMark === undefined) {
    throw new Error("The document agent extension did not add the area mark");
  }
  await agent.send(chat, { text: "Change the document." });
  let changes = 0;
  editor.onChange(() => {
    changes += 1;
  });
  return { editor, agent, areaMark, changes: () => changes };
}

/** Two areas: the title (1) and the second paragraph (2). */
function twoChanges() {
  return [
    edit("Title", "New title", "A clearer title."),
    edit("Second paragraph.", "Second text.", "A shorter text."),
    textAnswer("Done."),
  ];
}

/** The marked elements of the editor, in the sequence of the document. */
function markedElements(editor: BlockNoteEditor<any, any, any>): Element[] {
  return [
    ...(editor.domElement?.querySelectorAll(".bn-document-agent-marked-area") ??
      []),
  ];
}

/** The texts of the marked elements of the editor, in the sequence of the document. */
function markedTexts(editor: BlockNoteEditor<any, any, any>): string[] {
  return markedElements(editor).map((element) => element.textContent);
}

describe("DocumentAgentAreaMark", () => {
  it("marks the changes of one area only, and the mark is not a change of the document", async ({
    setupEditor,
  }) => {
    const { editor, areaMark, changes } = await review(
      setupEditor,
      twoChanges(),
    );

    areaMark.mark(2);
    expect(markedTexts(editor)).toEqual(["paragraph", "text"]);
    // A transaction that does not change the document keeps the mark.
    editor.transact((tr) => tr.setSelection(Selection.atStart(tr.doc)));
    expect(markedTexts(editor)).toEqual(["paragraph", "text"]);

    areaMark.mark(1);
    expect(markedTexts(editor)).toEqual(["T", "New t"]);

    areaMark.mark(undefined);
    expect(markedTexts(editor)).toEqual([]);
    expect(changes()).toBe(0);
  });

  it("ends the mark when the document changes, because the areas get new numbers", async ({
    setupEditor,
  }) => {
    const { editor, agent, areaMark } = await review(setupEditor, twoChanges());
    areaMark.mark(1);

    // After the reject of area 1, the change of the second paragraph is
    // area 1: a mark that stayed would now mark that change.
    agent.reject(areasOf({ agent })[0]);

    expect(agent.store.state).toEqual({
      status: "reviewing",
      areas: [{ id: 1, reasons: ["A shorter text."], lastBlockId: "p2" }],
    });
    expect(markedTexts(editor)).toEqual([]);
  });

  it("marks a block whose type changes as a block: the change is not in its text", async ({
    setupEditor,
  }) => {
    const { editor, areaMark } = await review(setupEditor, [
      edit("Second paragraph.", "## Second paragraph.", "A heading."),
      textAnswer("Done."),
    ]);

    areaMark.mark(1);

    const marked = markedElements(editor);
    expect(marked.map((element) => element.className)).toEqual([
      "bn-block-content bn-document-agent-marked-area",
    ]);
    expect(marked[0].textContent).toBe("Second paragraph.");
  });

  it("scrolls the editor to the marked area, and does nothing without a mark", async ({
    setupEditor,
  }) => {
    const { editor, areaMark } = await review(setupEditor, twoChanges());
    const scrolled: string[] = [];
    for (const element of editor.domElement?.querySelectorAll("*") ?? []) {
      element.scrollIntoView = () => {
        scrolled.push(element.textContent);
      };
    }

    areaMark.scrollToMark();
    expect(scrolled).toEqual([]);

    areaMark.mark(2);
    for (const element of markedElements(editor)) {
      element.scrollIntoView = () => {
        scrolled.push(element.textContent);
      };
    }
    areaMark.scrollToMark();
    // The first change of the area.
    expect(scrolled).toEqual(["paragraph"]);
  });
});
