import { describe, expect } from "vite-plus/test";

import { selectText, textsOf } from "../../testUtil.js";
import {
  lastRequestTexts,
  textAnswer,
  toolCallsAnswer,
} from "../../testUtilChat.js";
import { edit } from "../../testUtilReview.js";
import {
  earlierToolCall,
  reviewAfterRun,
  tabToolCall,
  yjsDocuments,
  yjsReviewer as setup,
  yjsReviewerOn,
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
  // For Yjs, a new block and a removed block are one suggestion each: the
  // block, not its text. Such a block is one change of the review, and
  // blocks of this kind with nothing between them are one area.

  /** A model that writes the document again as `markdown`. */
  function rewrite(markdown: string, reason = "") {
    return [
      toolCallsAnswer({
        toolName: "writeDocument",
        input: { markdown, reason },
      }),
      textAnswer("Done."),
    ];
  }

  const withNewBlock =
    "# Title\n\nFirst paragraph.\n\nA new paragraph.\n\nSecond paragraph.";
  const withoutFirstParagraph = "# Title\n\nSecond paragraph.";
  const added = [
    "Title",
    "First paragraph.",
    "A new paragraph.",
    "Second paragraph.",
  ];

  it("gives a new block one area, with the reason of its tool call and the block as its last block", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { editor, agent, chat } = await setup(
      { setupEditor, onTestFinished },
      rewrite(withNewBlock, "One more paragraph."),
    );

    const review = await reviewAfterRun({ agent, chat });

    // The editor shows the new block after the first paragraph.
    expect(review.areas).toEqual([
      {
        id: 1,
        reasons: ["One more paragraph."],
        lastBlockId: editor.document[2].id,
      },
    ]);
  });

  it("accepts the area of a new block: the main document gets the block, and the review ends", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { agent, chat, mainTexts } = await setup(
      { setupEditor, onTestFinished },
      rewrite(withNewBlock),
    );
    const review = await reviewAfterRun({ agent, chat });

    expect(agent.accept(review.areas[0])).toEqual({});

    expect(mainTexts()).toEqual(added);
    expect(agent.store.state).toEqual({ status: "idle" });
  });

  it("rejects the area of a new block: the block goes from the suggestion document, and the main document does not change", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { agent, chat, mainTexts, suggestionTexts } = await setup(
      { setupEditor, onTestFinished },
      rewrite(withNewBlock),
    );
    const review = await reviewAfterRun({ agent, chat });

    expect(agent.reject(review.areas[0])).toEqual({});

    expect(suggestionTexts()).toEqual(first);
    expect(mainTexts()).toEqual(first);
    expect(agent.store.state).toEqual({ status: "idle" });
  });

  it("accepts the area of a removed block: the block goes from the main document", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { agent, chat, mainTexts } = await setup(
      { setupEditor, onTestFinished },
      rewrite(withoutFirstParagraph),
    );
    const review = await reviewAfterRun({ agent, chat });
    expect(review.areas).toEqual([{ id: 1, reasons: [], lastBlockId: "p1" }]);

    expect(agent.accept(review.areas[0])).toEqual({});

    expect(mainTexts()).toEqual(["Title", "Second paragraph."]);
    expect(agent.store.state).toEqual({ status: "idle" });
  });

  it("rejects the area of a removed block: the two documents have the block, with its ID, and the review ends", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { editor, agent, chat, mainTexts, suggestionTexts } = await setup(
      { setupEditor, onTestFinished },
      rewrite(withoutFirstParagraph),
    );
    const review = await reviewAfterRun({ agent, chat });

    expect(agent.reject(review.areas[0])).toEqual({});

    expect(suggestionTexts()).toEqual(first);
    expect(mainTexts()).toEqual(first);
    expect(agent.store.state).toEqual({ status: "idle" });
    expect(editor.document.map(({ id }) => id)).toEqual(["title", "p1", "p2"]);
  });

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

  it("gives new blocks and removed blocks with nothing between them one area: a reject gives the blocks of the main document again", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { agent, chat, mainTexts, suggestionTexts } = await setup(
      { setupEditor, onTestFinished },
      rewrite("# Title\n\nAlpha\n\nBeta"),
    );
    const review = await reviewAfterRun({ agent, chat });
    expect(suggestionTexts()).toEqual(["Title", "Alpha", "Beta"]);
    expect(review.areas).toHaveLength(1);

    expect(agent.reject(review.areas[0])).toEqual({});

    expect(suggestionTexts()).toEqual(first);
    expect(mainTexts()).toEqual(first);
    expect(agent.store.state).toEqual({ status: "idle" });
  });

  it("gives a new block without text an area: an accept gives the main document the block", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const fixtures = { setupEditor, onTestFinished };
    const documents = await yjsDocuments();
    await earlierToolCall(documents, ([title, ...rest]) => [
      title,
      { type: "paragraph" },
      ...rest,
    ]);
    // The review of the earlier run continues when the editor mounts.
    const { editor, agent, mainTexts } = await yjsReviewerOn(
      fixtures,
      documents,
      [],
    );
    const review = agent.store.state;
    if (review.status !== "reviewing") {
      throw new Error("The new block is no review");
    }
    expect(review.areas).toEqual([
      {
        id: 1,
        reasons: ["An earlier run."],
        lastBlockId: editor.document[1].id,
      },
    ]);

    expect(agent.accept(review.areas[0])).toEqual({});

    expect(mainTexts()).toEqual(["Title", "", ...first.slice(1)]);
    expect(agent.store.state).toEqual({ status: "idle" });
  });

  it("rejects the removal of a block in a block: the copy is in the same block", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const fixtures = { setupEditor, onTestFinished };
    const documents = await yjsDocuments();
    // The main document gets the second paragraph in the first paragraph.
    await earlierToolCall(documents, ([title, p1, p2]) => [
      title,
      { ...p1, children: [p2] },
    ]);
    const { editor, agent } = await yjsReviewerOn(fixtures, documents, []);
    agent.acceptAll();
    // The agent of this tab removes the block in the first paragraph.
    await tabToolCall(agent, ([title, p1]) => [title, { ...p1, children: [] }]);
    const review = agent.store.state;
    if (review.status !== "reviewing") {
      throw new Error("The removal is no review");
    }

    expect(agent.reject(review.areas[0])).toEqual({});

    expect(agent.store.state).toEqual({ status: "idle" });
    expect(textsOf(editor.document)).toEqual(["Title", "First paragraph."]);
    expect(textsOf(editor.document[1].children)).toEqual(["Second paragraph."]);
  });
});

describe("YjsDocumentAgentExtension: a change of a block that Yjs shows as a removed block and a new block", () => {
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

  // The title is a paragraph: the suggestion document has a new block with
  // the ID of the title in the place of the heading.
  const withoutHeading = "Title\n\nFirst paragraph.\n\nSecond paragraph.";
  // The second paragraph is before the first paragraph: the suggestion
  // document has a new block with its ID at the new place.
  const withMove = "# Title\n\nSecond paragraph.\n\nFirst paragraph.";

  it("gives a change of a block type one area: an accept gives the main document the new type", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { editor, agent, chat } = await setup(
      { setupEditor, onTestFinished },
      rewrite(withoutHeading),
    );
    const review = await reviewAfterRun({ agent, chat });
    expect(review.areas).toEqual([
      { id: 1, reasons: [], lastBlockId: "title" },
    ]);

    expect(agent.accept(review.areas[0])).toEqual({});

    expect(agent.store.state).toEqual({ status: "idle" });
    expect(editor.document.map(({ id, type }) => [id, type])).toEqual([
      ["title", "paragraph"],
      ["p1", "paragraph"],
      ["p2", "paragraph"],
    ]);
  });

  it("rejects a change of a block type: the block keeps its type and its ID", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { editor, agent, chat, mainTexts } = await setup(
      { setupEditor, onTestFinished },
      rewrite(withoutHeading),
    );
    const review = await reviewAfterRun({ agent, chat });

    expect(agent.reject(review.areas[0])).toEqual({});

    expect(agent.store.state).toEqual({ status: "idle" });
    expect(mainTexts()).toEqual(first);
    expect(editor.document.map(({ id, type }) => [id, type])).toEqual([
      ["title", "heading"],
      ["p1", "paragraph"],
      ["p2", "paragraph"],
    ]);
  });

  it("gives a moved block two areas: a reject of the removal keeps the block at its old place as a copy with a new ID", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { editor, agent, chat, mainTexts, suggestionTexts } = await setup(
      { setupEditor, onTestFinished },
      rewrite(withMove),
    );
    const review = await reviewAfterRun({ agent, chat });
    expect(review.areas).toHaveLength(2);

    // The second area is the old place of the block.
    expect(agent.reject(review.areas[1])).toEqual({});

    expect(mainTexts()).toEqual(first);
    expect(suggestionTexts()).toEqual([
      "Title",
      "Second paragraph.",
      "First paragraph.",
      "Second paragraph.",
    ]);
    const open = agent.store.state;
    if (open.status !== "reviewing") {
      throw new Error("The new place of the block is no area");
    }
    expect(open.areas).toHaveLength(1);
    expect(agent.accept(open.areas[0])).toEqual({});
    expect(agent.store.state).toEqual({ status: "idle" });
    expect(textsOf(editor.document)).toEqual([
      "Title",
      "Second paragraph.",
      "First paragraph.",
      "Second paragraph.",
    ]);
    expect(new Set(editor.document.map(({ id }) => id)).size).toBe(4);
  });

  it("accepts the new place of a moved block while its old place is open: the main document has no two blocks with one ID", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { editor, agent, chat, mainTexts } = await setup(
      { setupEditor, onTestFinished },
      rewrite(withMove),
    );
    const review = await reviewAfterRun({ agent, chat });

    // The first area is the new place of the block.
    expect(agent.accept(review.areas[0])).toEqual({});

    expect(mainTexts()).toEqual([
      "Title",
      "Second paragraph.",
      "First paragraph.",
      "Second paragraph.",
    ]);
    const open = agent.store.state;
    if (open.status !== "reviewing") {
      throw new Error("The old place of the block is no area");
    }
    expect(open.areas).toHaveLength(1);
    // The user keeps the block at the two places.
    expect(agent.reject(open.areas[0])).toEqual({});
    expect(agent.store.state).toEqual({ status: "idle" });
    expect(textsOf(editor.document)).toEqual([
      "Title",
      "Second paragraph.",
      "First paragraph.",
      "Second paragraph.",
    ]);
    expect(new Set(editor.document.map(({ id }) => id)).size).toBe(4);
  });

  it("accepts the two places of a moved block: the block is only at its new place", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { editor, agent, chat } = await setup(
      { setupEditor, onTestFinished },
      rewrite(withMove),
    );
    const review = await reviewAfterRun({ agent, chat });
    agent.accept(review.areas[0]);
    const open = agent.store.state;
    if (open.status !== "reviewing") {
      throw new Error("The old place of the block is no area");
    }

    expect(agent.accept(open.areas[0])).toEqual({});

    expect(agent.store.state).toEqual({ status: "idle" });
    expect(textsOf(editor.document)).toEqual([
      "Title",
      "Second paragraph.",
      "First paragraph.",
    ]);
  });
});
