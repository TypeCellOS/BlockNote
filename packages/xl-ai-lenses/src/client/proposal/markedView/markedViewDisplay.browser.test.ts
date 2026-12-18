import type { PartialBlock } from "@blocknote/core";
import { describe, expect } from "vite-plus/test";

import type { SetupEditor } from "../../../../../../tests/src/commands/browser/setupEditor.js";
import { suggestionsOf, textsOf } from "../../../testUtil.js";
import { textAnswer, toolCallsAnswer } from "../../../testUtilChat.js";
import {
  appStore,
  areasOf,
  edit,
  reviewerOf,
  saved,
} from "../../../testUtilReview.js";
import { MarkedViewDocumentAgentExtension } from "../branch.js";

// The marked view through the document agent extension: the cases that the
// net-difference display shows in a different way, or cannot have. The view
// gets each tool call as suggestions; it is not the net difference of two
// documents. The tests of the branch that are true for each display run on
// the marked view with `VITE_PROPOSAL_DISPLAY=marked-view` (see
// `testUtilDisplay.ts`).

const paragraphs: PartialBlock[] = [
  { id: "a", type: "paragraph", content: "Alpha one two three." },
  { id: "b", type: "paragraph", content: "Bravo four five six." },
  { id: "c", type: "paragraph", content: "Charlie seven eight nine." },
  { id: "d", type: "paragraph", content: "Delta ten eleven twelve." },
];

function write(texts: string[], reason: string) {
  return toolCallsAnswer({
    toolName: "writeDocument",
    input: { markdown: `${texts.join("\n\n")}\n`, reason },
  });
}

const [A, B, C, D] = [
  "Alpha one two three.",
  "Bravo four five six.",
  "Charlie seven eight nine.",
  "Delta ten eleven twelve.",
];

async function reviewer(
  setupEditor: SetupEditor,
  answers: ReturnType<typeof textAnswer>[],
  initialContent: PartialBlock[] = paragraphs,
  store = appStore(),
) {
  const { editor } = await setupEditor({
    mountType: "dom",
    initialContent,
    trailingBlock: false,
    extensions: [MarkedViewDocumentAgentExtension(store.options)],
  });
  return { ...reviewerOf(editor, answers), store };
}

type Review = Awaited<ReturnType<typeof reviewer>>;

function suggestions(review: Review): string[] {
  return suggestionsOf(review.editor.prosemirrorState.doc);
}

/** The reasons of each area, by the suggestions of the area. */
function reasonsByArea(review: Review): Record<string, string[]> {
  return Object.fromEntries(
    areasOf(review).map((area) => [
      suggestions(review)
        .filter((suggestion) => suggestion.includes(` ${area.id}: `))
        .map((suggestion) => suggestion.replace(` ${area.id}:`, ":"))
        .join(" | "),
      area.reasons,
    ]),
  );
}

describe("the marked view: a change in a suggestion of an earlier tool call", () => {
  it("gives a removal in inserted text no mark of its own: the insertion has the reasons of the two tool calls", async ({
    setupEditor,
  }) => {
    const review = await reviewer(setupEditor, [
      edit(A, "Alpha one big red two three.", "More detail."),
      edit(
        "Alpha one big red two three.",
        "Alpha one big two three.",
        "Not red.",
      ),
      textAnswer("Done."),
    ]);

    await review.agent.send(review.chat, { text: "Improve." });

    expect(reasonsByArea(review)).toEqual({
      "insertion: big ": ["More detail.", "Not red."],
    });
  });

  it("gives a change in a new block no mark of its own: the new block has the reasons of the two tool calls", async ({
    setupEditor,
  }) => {
    const review = await reviewer(setupEditor, [
      write([A, "New text here.", B, C, D], "A new paragraph."),
      write([A, "New words here.", B, C, D], "Better words."),
      textAnswer("Done."),
    ]);

    await review.agent.send(review.chat, { text: "Improve." });

    expect(reasonsByArea(review)).toEqual({
      "block insertion: New words here. | insertion: New words here.": [
        "A new paragraph.",
        "Better words.",
      ],
    });
  });

  it("shows no change after a tool call that takes back the only change, and the review ends", async ({
    setupEditor,
  }) => {
    const review = await reviewer(setupEditor, [
      edit(A, "Alpha 1 two three.", "A digit."),
      edit("Alpha 1 two three.", A, "No digit."),
      textAnswer("Done."),
    ]);

    await review.agent.send(review.chat, { text: "Improve." });

    expect(suggestions(review)).toEqual([]);
    expect(review.agent.store.state.status).toBe("idle");
  });

  it("shows only the other change after a tool call that takes back one of two changes", async ({
    setupEditor,
  }) => {
    const review = await reviewer(setupEditor, [
      edit(A, "Alpha 1 two three.", "A digit."),
      edit(B, "Bravo 4 five six.", "A second digit."),
      edit("Alpha 1 two three.", A, "No digit."),
      textAnswer("Done."),
    ]);

    await review.agent.send(review.chat, { text: "Improve." });

    expect(reasonsByArea(review)).toEqual({
      "deletion: four | insertion: 4": ["A second digit."],
    });
  });

  it("keeps a changed word as one change if a later tool call changes it again", async ({
    setupEditor,
  }) => {
    const review = await reviewer(setupEditor, [
      edit(A, "Alpha one twelve three.", "A number."),
      edit(
        "Alpha one twelve three.",
        "Alpha one twenty three.",
        "A larger number.",
      ),
      textAnswer("Done."),
    ]);

    await review.agent.send(review.chat, { text: "Improve." });

    expect(reasonsByArea(review)).toEqual({
      "deletion: two | insertion: twenty": ["A number.", "A larger number."],
    });
  });
});

describe("the marked view: an attribute that two tool calls change", () => {
  const heading: PartialBlock[] = [
    { id: "h", type: "heading", props: { level: 1 }, content: "Title" },
    { id: "a", type: "paragraph", content: A },
  ];

  it("keeps the first value: a reject gives the document as it was", async ({
    setupEditor,
  }) => {
    const review = await reviewer(
      setupEditor,
      [
        write(["## Title", A], "A smaller title."),
        write(["### Title", A], "The smallest title."),
        textAnswer("Done."),
      ],
      heading,
    );

    await review.agent.send(review.chat, { text: "Improve." });

    const [area] = areasOf(review);
    expect(area.reasons).toEqual(["A smaller title.", "The smallest title."]);
    review.agent.reject(area);
    expect(review.editor.document[0].props.level).toBe(1);
  });

  it("shows no change after a change back to the first value", async ({
    setupEditor,
  }) => {
    const review = await reviewer(
      setupEditor,
      [
        write(["## Title", A], "A smaller title."),
        write(["# Title", A], "The first title again."),
        textAnswer("Done."),
      ],
      heading,
    );

    await review.agent.send(review.chat, { text: "Improve." });

    expect(suggestions(review)).toEqual([]);
  });
});

describe("the marked view: a moved block with a change of its text", () => {
  it("shows a text change and then a move: the old place has the block as it was, and the two places have the two reasons", async ({
    setupEditor,
  }) => {
    const review = await reviewer(setupEditor, [
      edit(B, "Bravo 4 five six.", "A digit."),
      write([A, C, "Bravo 4 five six.", D], "Bravo after Charlie."),
      textAnswer("Done."),
    ]);

    await review.agent.send(review.chat, { text: "Improve." });

    expect(textsOf(review.agent.mainDocument())).toEqual([A, B, C, D]);
    const reasons = Object.values(reasonsByArea(review));
    expect(reasons).toHaveLength(2);
    for (const each of reasons) {
      expect([...each].sort()).toEqual(["A digit.", "Bravo after Charlie."]);
    }
  });

  it("shows a move and then a text change: the new place has the two reasons, the old place the reason of the move", async ({
    setupEditor,
  }) => {
    const review = await reviewer(setupEditor, [
      write([A, C, B, D], "Bravo after Charlie."),
      edit(B, "Bravo 4 five six.", "A digit."),
      textAnswer("Done."),
    ]);

    await review.agent.send(review.chat, { text: "Improve." });

    expect(textsOf(review.agent.mainDocument())).toEqual([A, B, C, D]);
    const byArea = reasonsByArea(review);
    const places = Object.keys(byArea);
    const old = places.find((place) => place.includes("deletion"));
    const fresh = places.find((place) => place.includes("insertion"));
    expect(byArea[old ?? ""]).toEqual(["Bravo after Charlie."]);
    expect(byArea[fresh ?? ""]).toEqual(["Bravo after Charlie.", "A digit."]);
  });

  it("accepts the new place alone after a text change and a move: the old place stays open as a copy", async ({
    setupEditor,
  }) => {
    const review = await reviewer(setupEditor, [
      edit(B, "Bravo 4 five six.", "A digit."),
      write([A, C, "Bravo 4 five six.", D], "Bravo after Charlie."),
      textAnswer("Done."),
    ]);
    await review.agent.send(review.chat, { text: "Improve." });
    const areas = areasOf(review);
    const fresh = areas.find((area) =>
      suggestions(review).some((suggestion) =>
        suggestion.startsWith(`block insertion ${area.id}:`),
      ),
    );

    review.agent.accept(fresh ?? areas[0]);

    expect(textsOf(review.editor.document)).toEqual([
      A,
      B,
      C,
      "Bravo 4 five six.",
      D,
    ]);
    const ids = review.agent.mainDocument().map((block) => block.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(areasOf(review)).toHaveLength(1);
  });
});

describe("the marked view: a swap of two blocks and a change at a different place", () => {
  const texts: Record<string, string> = {
    A: "Alpha one two three.",
    B: "Bravo four five six.",
    C: "Charlie seven eight nine.",
    C2: "Charlie changed eight nine.",
    D: "Delta ten eleven twelve.",
    E: "Echo red green blue.",
    F: "Foxtrot sun moon star.",
    G: "Golf north south west.",
    N: "November added text here.",
  };
  const keys = (list: string[], reason: string) =>
    write(
      list.map((key) => texts[key]),
      reason,
    );

  // The case of a limit of the net-difference display: after a decision on
  // a different area, it shows the other block of the swap as the moved
  // block, and the reasons go to a different area.
  it("keeps the reasons of each area after a decision on a different area: the view does not change the block that it shows as moved", async ({
    setupEditor,
  }) => {
    const review = await reviewer(
      setupEditor,
      [
        keys(["F", "A", "B", "C", "D", "E", "G"], "Move F."),
        keys(["F", "A", "C", "B", "D", "E", "G"], "Swap B C."),
        textAnswer("Done."),
        keys(["F", "A", "C", "B", "N", "D", "E", "G"], "Insert N."),
        textAnswer("Done."),
        keys(["F", "A", "C2", "B", "N", "D", "E", "G"], "Change C."),
        textAnswer("Done."),
      ],
      ["A", "B", "C", "D", "E", "F", "G"].map((key) => ({
        id: key.toLowerCase(),
        type: "paragraph",
        content: texts[key],
      })),
    );
    await review.agent.send(review.chat, { text: "Move." });
    await review.agent.send(review.chat, { text: "Insert." });
    await review.agent.send(review.chat, { text: "Change." });
    const before = reasonsByArea(review);
    const areas = areasOf(review);

    // The old place of Foxtrot is the last area.
    review.agent.reject(areas[areas.length - 1]);

    const after = reasonsByArea(review);
    for (const [area, reasons] of Object.entries(after)) {
      expect(reasons).toEqual(before[area]);
      if (area.includes("November")) {
        expect(reasons).not.toContain("Change C.");
      }
      if (area.includes("changed")) {
        expect(reasons).toContain("Change C.");
        expect(reasons).not.toContain("Insert N.");
      }
    }
  });
});

describe("the marked view: decisions and the log", () => {
  // The net-difference display shows the two words as one change ("seven
  // eight" to "7 8"), with the two reasons.
  it("continues after a decision: a later tool call adds its own suggestion to the view that is left", async ({
    setupEditor,
  }) => {
    const review = await reviewer(setupEditor, [
      edit(A, "Alpha 1 two three.", "A digit."),
      edit(C, "Charlie 7 eight nine.", "A second digit."),
      textAnswer("Done."),
      edit("Charlie 7 eight nine.", "Charlie 7 8 nine.", "A third digit."),
      textAnswer("Done."),
    ]);
    await review.agent.send(review.chat, { text: "Improve." });

    review.agent.accept(areasOf(review)[0]);
    await review.agent.send(review.chat, { text: "More." });

    expect(textsOf(review.editor.document)[0]).toBe("Alpha 1 two three.");
    expect(reasonsByArea(review)).toEqual({
      "deletion: seven | insertion: 7": ["A second digit."],
      "deletion: eight | insertion: 8": ["A third digit."],
    });
  });

  it("makes the same view from the log after a reload that follows an accept, a reject and a later tool call", async ({
    setupEditor,
  }) => {
    const review = await reviewer(setupEditor, [
      edit(A, "Alpha 1 two three.", "A digit."),
      edit(B, "Bravo 4 five six.", "A second digit."),
      write([A.replace("one", "1"), "Bravo 4 five six.", D, C], "Delta first."),
      edit(D, "Delta 10 eleven twelve.", "A third digit."),
      textAnswer("Done."),
      edit(
        "Charlie seven eight nine.",
        "Charlie 7 eight nine.",
        "A fourth digit.",
      ),
      textAnswer("Done."),
    ]);
    await review.agent.send(review.chat, { text: "Improve." });
    review.agent.accept(areasOf(review)[0]);
    review.agent.reject(areasOf(review)[0]);
    await review.agent.send(review.chat, { text: "More." });

    const { editor } = await setupEditor({
      mountType: "dom",
      initialContent: saved(review.agent.mainDocument()),
      trailingBlock: false,
      extensions: [
        MarkedViewDocumentAgentExtension(appStore(review.store.kept()).options),
      ],
    });
    const reloaded = reviewerOf(editor, []);
    expect(reloaded.agent.store.state.status).toBe("reviewing");

    expect(suggestionsOf(editor.prosemirrorState.doc)).toEqual(
      suggestions(review),
    );
    expect(areasOf(reloaded)).toEqual(areasOf(review));
  });
});
