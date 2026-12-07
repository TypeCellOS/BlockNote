import { describe, expect } from "vite-plus/test";

import { textAnswer } from "../../testUtilChat.js";
import { edit } from "../../testUtilReview.js";
import { markedTexts } from "../../testUtilUI.js";
import { reviewAfterRun, yjsReviewer } from "../../testUtilYjs.js";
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
});
