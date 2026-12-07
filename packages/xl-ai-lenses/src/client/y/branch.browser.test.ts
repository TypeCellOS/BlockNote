import { describe, expect } from "vite-plus/test";

import { selectText, textsOf } from "../../testUtil.js";
import {
  lastRequestTexts,
  textAnswer,
  toolCallsAnswer,
} from "../../testUtilChat.js";
import { edit } from "../../testUtilReview.js";
import {
  reviewAfterRun,
  yjsReviewer as setup,
  yjsTwoTabs,
} from "../../testUtilYjs.js";

// The document agent on a document of Yjs 14: the extension with the branch
// of the suggestion document in a mounted editor, a chat with a mock model,
// and the decisions of Yjs. The part of the app (the documents, the
// attributions and the renderer of the two documents) is in
// `testUtilYjs.ts`.

/** A model that changes the title and the second paragraph, each with a reason: two areas. */
function twoChanges() {
  return [
    edit("Title", "New title", "A clearer title."),
    edit("Second paragraph.", "Second text.", "A shorter text."),
    textAnswer("Done."),
  ];
}

const twoAreas = [
  { id: 1, reasons: ["A clearer title."], lastBlockId: "title" },
  { id: 2, reasons: ["A shorter text."], lastBlockId: "p2" },
];

const first = ["Title", "First paragraph.", "Second paragraph."];
const changed = ["New title", "First paragraph.", "Second text."];

describe("YjsDocumentAgentExtension", () => {
  it("writes the tool calls into the suggestion document: the main document does not change, and the review has an area for each change", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { editor, mainTexts, suggestionTexts, ...run } = await setup(
      { setupEditor, onTestFinished },
      twoChanges(),
    );

    const review = await reviewAfterRun(run);

    expect(mainTexts()).toEqual(first);
    expect(suggestionTexts()).toEqual(changed);
    expect(review.areas).toEqual(twoAreas);
    expect(editor.isEditable).toBe(false);
  });

  it("shows the changes with the classes of the agent look, and with the user of the agent", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { editor, ...run } = await setup(
      { setupEditor, onTestFinished },
      twoChanges(),
    );

    await reviewAfterRun(run);

    const root = editor.domElement;
    expect(root?.querySelector(".bn-ai-suggestion-insert")).not.toBeNull();
    expect(root?.querySelector(".bn-ai-suggestion-delete")).not.toBeNull();
    expect(root?.querySelector(".bn-suggestion-mark")).toBeNull();
    expect(root?.querySelector("ins")?.dataset["userIds"]).toBe('["agent"]');
  });

  it("accepts all: the main document gets the changes, and the review ends", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { editor, agent, chat, mainTexts } = await setup(
      { setupEditor, onTestFinished },
      twoChanges(),
    );
    await reviewAfterRun({ agent, chat });

    expect(agent.acceptAll()).toEqual({});

    expect(mainTexts()).toEqual(changed);
    expect(agent.store.state).toEqual({ status: "idle" });
    expect(editor.isEditable).toBe(true);
    expect(textsOf(editor.document)).toEqual(changed);
  });

  it("rejects all: the two documents do not change, and the review ends", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { editor, agent, chat, mainTexts, suggestionTexts } = await setup(
      { setupEditor, onTestFinished },
      twoChanges(),
    );
    await reviewAfterRun({ agent, chat });

    expect(agent.rejectAll()).toEqual({});

    expect(mainTexts()).toEqual(first);
    expect(suggestionTexts()).toEqual(first);
    expect(agent.store.state).toEqual({ status: "idle" });
    expect(textsOf(editor.document)).toEqual(first);
  });

  it("ends the review: an edit of the user after the review goes into the main document", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { editor, agent, chat, mainTexts } = await setup(
      { setupEditor, onTestFinished },
      twoChanges(),
    );
    await reviewAfterRun({ agent, chat });
    agent.rejectAll();

    editor.updateBlock("p1", { content: "Text of the user." });

    expect(mainTexts()).toEqual([
      "Title",
      "Text of the user.",
      "Second paragraph.",
    ]);
  });

  it("accepts one area: only its change goes into the main document, and the other area stays", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { agent, chat, mainTexts } = await setup(
      { setupEditor, onTestFinished },
      twoChanges(),
    );
    const review = await reviewAfterRun({ agent, chat });

    expect(agent.accept(review.areas[0])).toEqual({});

    expect(mainTexts()).toEqual([
      "New title",
      "First paragraph.",
      "Second paragraph.",
    ]);
    expect(agent.store.state).toEqual({
      status: "reviewing",
      areas: [{ id: 1, reasons: ["A shorter text."], lastBlockId: "p2" }],
    });
  });

  it("rejects one area: only its change goes from the suggestion document, and the main document does not change", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { agent, chat, mainTexts, suggestionTexts } = await setup(
      { setupEditor, onTestFinished },
      twoChanges(),
    );
    const review = await reviewAfterRun({ agent, chat });

    expect(agent.reject(review.areas[0])).toEqual({});

    expect(mainTexts()).toEqual(first);
    expect(suggestionTexts()).toEqual([
      "Title",
      "First paragraph.",
      "Second text.",
    ]);
  });

  it("gives the main document during a review", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { agent, chat } = await setup(
      { setupEditor, onTestFinished },
      twoChanges(),
    );
    await reviewAfterRun({ agent, chat });

    expect(textsOf(agent.mainDocument())).toEqual(first);
  });

  it("continues the review of an earlier session of the editor by itself: the editor shows the changes of the suggestion document", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { editor, agent, mainTexts } = await setup(
      { setupEditor, onTestFinished },
      [],
      changed,
    );

    expect(agent.store.state).toEqual({
      status: "reviewing",
      areas: [
        { id: 1, reasons: ["An earlier run."], lastBlockId: "title" },
        { id: 2, reasons: ["An earlier run."], lastBlockId: "p2" },
      ],
    });
    expect(editor.isEditable).toBe(false);
    expect(agent.acceptAll()).toEqual({});
    expect(mainTexts()).toEqual(changed);
  });

  it("opens no review when the suggestion document has no change", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { agent } = await setup({ setupEditor, onTestFinished }, []);

    expect(agent.store.state).toEqual({ status: "idle" });
  });

  it("rejects all of a kept review: the changes of the suggestion document go, and the main document does not change", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { agent, mainTexts, suggestionTexts } = await setup(
      { setupEditor, onTestFinished },
      [],
      changed,
    );

    expect(agent.rejectAll()).toEqual({});

    expect(mainTexts()).toEqual(first);
    expect(suggestionTexts()).toEqual(first);
    expect(agent.store.state).toEqual({ status: "idle" });
  });

  it("gives an area the reasons of each tool call that changed it, and the reason of a removal", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { agent, chat, suggestionTexts } = await setup(
      { setupEditor, onTestFinished },
      [
        edit("First paragraph.", "First.", "One word is enough."),
        edit("Second paragraph.", "Second text.", "A shorter text."),
        // Next to the text of the tool call before: one area.
        edit("Second text.", "Second short text.", "Say that it is short."),
        textAnswer("Done."),
      ],
    );

    const review = await reviewAfterRun({ agent, chat });

    expect(suggestionTexts()).toEqual([
      "Title",
      "First.",
      "Second short text.",
    ]);
    expect(review.areas).toEqual([
      { id: 1, reasons: ["One word is enough."], lastBlockId: "p1" },
      {
        id: 2,
        reasons: ["A shorter text.", "Say that it is short."],
        lastBlockId: "p2",
      },
    ]);
  });
});

describe("YjsDocumentAgentExtension: the selection", () => {
  it("tells the agent the selection in the suggestion document during a review: not the text that the agent removed", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { editor, agent, chat, model } = await setup(
      { setupEditor, onTestFinished },
      [
        edit("Title", "Up", "A shorter title."),
        textAnswer("Done."),
        textAnswer("Done."),
      ],
    );
    await agent.send(chat, { text: "Change the title." });
    // The editor shows the removed "Title" and the inserted "Up".
    const title =
      editor.prosemirrorState.doc.firstChild?.firstChild?.textContent;
    expect(title?.length).toBe("TitleUp".length);
    selectText(editor, title ?? "");

    await agent.send(chat, { text: "Translate this.", useSelection: true });

    expect(lastRequestTexts(model)[0].split("\n").slice(1)).toEqual([
      'The selected text: "Up"',
      'The markdown of its blocks: "# Up"',
    ]);
  });
});

describe("YjsDocumentAgentExtension: two tabs of a shared document", () => {
  it("shows the decision of the other tab: a decision on an old card is outdated, and the next card decides its own change", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { first: firstTab, openSecond } = await yjsTwoTabs(
      { setupEditor, onTestFinished },
      twoChanges(),
    );
    const firstReview = await reviewAfterRun(firstTab);
    // The second tab continues the open review when it mounts.
    const secondTab = await openSecond();
    const oldState = secondTab.agent.store.state;
    if (oldState.status !== "reviewing") {
      throw new Error("The second tab has no review");
    }

    expect(firstTab.agent.accept(firstReview.areas[0])).toEqual({});

    // The extension sees the change of the other tab after the task.
    await expect
      .poll(() => secondTab.agent.store.state)
      .toEqual({
        status: "reviewing",
        areas: [{ id: 1, reasons: ["A shorter text."], lastBlockId: "p2" }],
      });
    expect(secondTab.agent.accept(oldState.areas[0])).toEqual({
      error: "outdated",
    });
    expect(firstTab.mainTexts()).toEqual([
      "New title",
      "First paragraph.",
      "Second paragraph.",
    ]);
  });

  it("ends the review of the other tab when the last change is decided", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { first: firstTab, openSecond } = await yjsTwoTabs(
      { setupEditor, onTestFinished },
      twoChanges(),
    );
    await reviewAfterRun(firstTab);
    const secondTab = await openSecond();
    expect(secondTab.agent.store.state.status).toBe("reviewing");

    expect(firstTab.agent.acceptAll()).toEqual({});

    await expect
      .poll(() => secondTab.agent.store.state)
      .toEqual({ status: "idle" });
    expect(secondTab.editor.isEditable).toBe(true);
    expect(firstTab.mainTexts()).toEqual(changed);
  });
});

describe("YjsDocumentAgentExtension: a new block and a removed block", () => {
  /** A model that writes the document again as `markdown`. */
  function rewrite(markdown: string) {
    return [
      toolCallsAnswer({
        toolName: "writeDocument",
        input: { markdown, reason: "" },
      }),
      textAnswer("Done."),
    ];
  }

  const withNewBlock =
    "# Title\n\nFirst paragraph.\n\nA new paragraph.\n\nSecond paragraph.";
  const withoutFirstParagraph = "# Title\n\nSecond paragraph.";

  it("rejects all with a removed block: the block is in the two documents again", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { agent, chat, mainTexts, suggestionTexts } = await setup(
      { setupEditor, onTestFinished },
      rewrite(withoutFirstParagraph),
    );
    await reviewAfterRun({ agent, chat });
    expect(suggestionTexts()).toEqual(["Title", "Second paragraph."]);

    expect(agent.rejectAll()).toEqual({});

    expect(mainTexts()).toEqual(first);
    expect(suggestionTexts()).toEqual(first);
  });

  // The two tests below fail: a known defect. An area is a run of text
  // with a suggestion mark, and a decision on it is a decision of Yjs at
  // the first place of that text. For a new block and for a removed block,
  // the suggestion of Yjs is the block, not its text. Yjs then finds no
  // suggestion that it can decide at the place in the text, and the
  // decision changes nothing: the area stays. "Accept all" and "Reject all"
  // decide these changes.
  it.fails("KNOWN: accepts the area of a new block: the main document gets the block", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { agent, chat, mainTexts } = await setup(
      { setupEditor, onTestFinished },
      rewrite(withNewBlock),
    );
    const review = await reviewAfterRun({ agent, chat });

    agent.accept(review.areas[0]);

    expect(mainTexts()).toEqual([
      "Title",
      "First paragraph.",
      "A new paragraph.",
      "Second paragraph.",
    ]);
  });

  it.fails("KNOWN: rejects the area of a removed block: the suggestion document has the block again", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { agent, chat, suggestionTexts } = await setup(
      { setupEditor, onTestFinished },
      rewrite(withoutFirstParagraph),
    );
    const review = await reviewAfterRun({ agent, chat });

    agent.reject(review.areas[0]);

    expect(suggestionTexts()).toEqual(first);
  });
});
