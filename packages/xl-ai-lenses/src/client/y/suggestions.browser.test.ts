import { describe, expect } from "vite-plus/test";

import { tableOf } from "../../testUtil.js";
import { textAnswer, toolCallsAnswer } from "../../testUtilChat.js";
import { edit } from "../../testUtilReview.js";
import { markedTexts } from "../../testUtilUI.js";
import {
  earlierToolCall,
  reviewAfterRun,
  yjsDocumentsOf,
  yjsReviewer,
  yjsReviewerOn,
} from "../../testUtilYjs.js";
import { DocumentAgentAreaMark } from "../areaMark.js";

// The suggestions of core in the editor of a review of the Yjs 14 mode: the
// change of each node (`changesOfDocument`), through the mark of one area
// and the texts of the areas.

/** Two areas: the title (1) and the second paragraph (2). */
function twoChanges() {
  return [
    edit("Title", "New title", "A clearer title."),
    edit("Second paragraph.", "Second text.", "A shorter text."),
    textAnswer("Done."),
  ];
}

describe("changesOfDocument", () => {
  it("marks only the changes of the marked area", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { editor, ...run } = await yjsReviewer(
      { setupEditor, onTestFinished },
      twoChanges(),
    );
    await reviewAfterRun(run);
    const areaMark = editor.getExtension(DocumentAgentAreaMark);
    if (areaMark === undefined) {
      throw new Error("The Yjs 14 mode did not add the area mark");
    }

    areaMark.mark(2);

    expect(markedTexts(editor)).toBe("paragraphtext");
  });

  it("gives the new words and the removed words of each area", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { editor, ...run } = await yjsReviewer(
      { setupEditor, onTestFinished },
      [
        ...twoChanges().slice(0, 2),
        edit("First paragraph.", "First.", "One word is enough."),
        textAnswer("Done."),
      ],
    );
    await reviewAfterRun(run);
    const areaMark = editor.getExtension(DocumentAgentAreaMark);
    if (areaMark === undefined) {
      throw new Error("The Yjs 14 mode did not add the area mark");
    }

    expect(Object.fromEntries(areaMark.textsOf())).toEqual({
      1: { inserted: "New title", removed: "Title" },
      2: { inserted: "", removed: "paragraph." },
      3: { inserted: "text.", removed: "paragraph." },
    });
  });

  it("gives a new block and a removed block as one change each: the mark is on the block, and the texts have the text of the block", async ({
    setupEditor,
    onTestFinished,
  }) => {
    /** A call of `writeDocument` with this markdown. */
    function rewrite(markdown: string) {
      return toolCallsAnswer({
        toolName: "writeDocument",
        input: { markdown, reason: "" },
      });
    }
    const { editor, ...run } = await yjsReviewer(
      { setupEditor, onTestFinished },
      [
        // A new paragraph after the title (area 1), then no second
        // paragraph (area 2).
        rewrite(
          "# Title\n\nA new paragraph.\n\nFirst paragraph.\n\nSecond paragraph.",
        ),
        rewrite("# Title\n\nA new paragraph.\n\nFirst paragraph."),
        textAnswer("Done."),
      ],
    );
    await reviewAfterRun(run);
    const areaMark = editor.getExtension(DocumentAgentAreaMark);
    if (areaMark === undefined) {
      throw new Error("The Yjs 14 mode did not add the area mark");
    }

    areaMark.mark(1);
    expect(markedTexts(editor)).toBe("A new paragraph.");
    areaMark.mark(2);
    expect(markedTexts(editor)).toBe("Second paragraph.");
    expect(Object.fromEntries(areaMark.textsOf())).toEqual({
      1: { inserted: "A new paragraph.", removed: "" },
      2: { inserted: "", removed: "Second paragraph." },
    });
  });

  it("gives a new row of a table as one change: the mark is on the row", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const documents = yjsDocumentsOf([tableOf([["A", "B"]])]);
    // The agent adds a row, and changes the text of a cell of the first row.
    await earlierToolCall(documents, () => [
      tableOf([
        ["A", "B2"],
        ["C", "D"],
      ]),
    ]);
    // The review of the earlier tool call continues when the editor mounts.
    const { editor } = await yjsReviewerOn(
      { setupEditor, onTestFinished },
      documents,
      [],
    );
    const areaMark = editor.getExtension(DocumentAgentAreaMark);
    if (areaMark === undefined) {
      throw new Error("The Yjs 14 mode did not add the area mark");
    }

    // Area 1 is the text of the cell, and area 2 is the row.
    areaMark.mark(2);

    expect(markedTexts(editor)).toBe("CD");
  });
});
