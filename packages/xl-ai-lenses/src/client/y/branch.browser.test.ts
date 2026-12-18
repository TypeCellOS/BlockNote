import { SuggestionsExtension } from "@blocknote/core/y";
import { describe, expect, vi } from "vite-plus/test";

import { rowsOf, selectText, tableOf, textsOf } from "../../testUtil.js";
import {
  lastRequestTexts,
  textAnswer,
  toolCallsAnswer,
} from "../../testUtilChat.js";
import { edit } from "../../testUtilReview.js";
import {
  earlierToolCall,
  hasOpenSuggestion,
  reviewAfterRun,
  tabToolCall,
  yjsDocuments,
  yjsDocumentsOf,
  yjsReviewer as setup,
  yjsReviewerOn,
  yjsTwoSlowTabs,
  yjsTwoTabs,
} from "../../testUtilYjs.js";
import type { ReviewArea } from "../branch.js";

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

  it("shows the changes with the marks of core, with the author and the agent as the source", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { editor, ...run } = await setup(
      { setupEditor, onTestFinished },
      twoChanges(),
    );

    await reviewAfterRun(run);

    // The style of the package colors the marks with
    // `data-attribution-source="ai"`.
    const root = editor.domElement!;
    for (const wrapper of ["ins", "del"]) {
      const mark = root.querySelector<HTMLElement>(wrapper)!;
      expect(mark.dataset["userIds"]).toBe('["agent"]');
      expect(mark.dataset["attributionSource"]).toBe("ai");
      expect(mark.firstElementChild!.classList).toContain("bn-suggestion-mark");
    }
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

  it("takes an edit of the editor during a review into the main document: it never becomes a suggestion", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { editor, agent, chat, mainTexts, suggestionTexts } = await setup(
      { setupEditor, onTestFinished },
      twoChanges(),
    );
    const { areas } = await reviewAfterRun({ agent, chat });

    editor.updateBlock("p1", { content: "Text of the user." });

    expect(mainTexts()).toEqual([
      "Title",
      "Text of the user.",
      "Second paragraph.",
    ]);
    expect(suggestionTexts()).toEqual([
      "New title",
      "Text of the user.",
      "Second text.",
    ]);
    expect(agent.store.state).toEqual({ status: "reviewing", areas });
  });

  it("ends the review that a failed first write opened: the editor is editable, and an edit of the user goes into the main document", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const documents = await yjsDocuments();
    const { editor, agent, chat, mainTexts } = await yjsReviewerOn(
      { setupEditor, onTestFinished },
      {
        ...documents,
        agentChanges: {
          ...documents.agentChanges,
          write: () => Promise.reject(new Error("The write did not arrive")),
        },
      },
      [edit("Title", "New title", "A clearer title."), textAnswer("Done.")],
    );

    await agent.send(chat, { text: "Change the title." });

    expect(agent.store.state).toEqual({ status: "idle" });
    expect(editor.isEditable).toBe(true);
    editor.updateBlock("p1", { content: "Text of the user." });
    expect(mainTexts()).toEqual([
      "Title",
      "Text of the user.",
      "Second paragraph.",
    ]);
  });

  it("stays read-only if the end of the review throws: an edit of the user never becomes a change of the review", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { editor, agent, chat } = await setup(
      { setupEditor, onTestFinished },
      twoChanges(),
    );
    await reviewAfterRun({ agent, chat });
    const suggestions = editor.getExtension(SuggestionsExtension);
    if (suggestions === undefined) {
      throw new Error("The editor has no suggestions extension");
    }
    vi.spyOn(suggestions, "disableSuggestions").mockImplementationOnce(() => {
      throw new Error("A fault at the end of the review");
    });

    expect(() => agent.rejectAll()).toThrow("A fault at the end of the review");

    expect(editor.isEditable).toBe(false);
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

  // Fails: a known defect. `hasChanges` of the branch compares the blocks
  // of the two documents. After a change that the agent takes back with a
  // second tool call, the blocks are equal, but the suggestion document has
  // a removed text and a new text with the same characters. No review
  // opens, thus no decision makes the two Y.Docs equal, and the next review
  // shows the old difference as an area in the first paragraph.
  it.fails("KNOWN: shows no area for a change that the agent took back before the review", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const documents = await yjsDocuments();
    // Two tool calls: a new text in the first paragraph, and the old text
    // again.
    await earlierToolCall(documents, ([title, p1, p2]) => [
      title,
      { ...p1, content: "First section." },
      p2,
    ]);
    await earlierToolCall(documents, ([title, p1, p2]) => [
      title,
      { ...p1, content: "First paragraph." },
      p2,
    ]);
    const { agent } = await yjsReviewerOn(
      { setupEditor, onTestFinished },
      documents,
      [],
    );
    expect(agent.store.state).toEqual({ status: "idle" });

    // A later change of the agent of this tab, in the second paragraph only.
    await tabToolCall(agent, ([title, p1, p2]) => [
      title,
      p1,
      { ...p2, content: "Second text." },
    ]);

    const review = agent.store.state;
    if (review.status !== "reviewing") {
      throw new Error("The change of the second paragraph is no review");
    }
    expect(review.areas.map(({ lastBlockId }) => lastBlockId)).toEqual(["p2"]);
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

  it("tells the agent a block of the suggestion document for a cursor in a child block that the agent removed", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const documents = yjsDocumentsOf([
      {
        id: "parent",
        type: "paragraph",
        content: "Parent.",
        children: [{ id: "child", type: "paragraph", content: "Child." }],
      },
      { id: "after", type: "paragraph", content: "After." },
    ]);
    // The agent removed the only child block.
    await earlierToolCall(documents, ([parent, after]) => [
      { ...parent, children: [] },
      after,
    ]);
    const { editor, agent, chat, model } = await yjsReviewerOn(
      { setupEditor, onTestFinished },
      documents,
      [textAnswer("Done.")],
    );
    // The editor shows the removed "Child.".
    selectText(editor, "Child", { cursorAfter: true });

    await agent.send(chat, { text: "Add a line here.", useSelection: true });

    // The cursor goes to the next place of the suggestion document: the
    // start of the next block.
    expect(lastRequestTexts(model)[0].split("\n").slice(1)).toEqual([
      'The markdown of the block: "After."',
      'The text of the block before the cursor: ""',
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

describe("YjsDocumentAgentExtension: two tabs that decide the same area before the decision of the other tab arrives", () => {
  /**
   * Two tabs with the open review of the changes of `answers`, on a slow
   * network (see `yjsTwoSlowTabs`). `decideInEach` makes its decision in
   * the first tab and in the second tab, and then each tab gets the
   * decision of the other tab.
   */
  async function bothDecide(
    fixtures: Parameters<typeof yjsTwoSlowTabs>[0],
    answers: Parameters<typeof yjsTwoSlowTabs>[1],
    decideInEach: (
      agent: Awaited<ReturnType<typeof setup>>["agent"],
      areas: readonly ReviewArea[],
    ) => void,
  ) {
    const {
      first: firstTab,
      openSecond,
      send,
    } = await yjsTwoSlowTabs(fixtures, answers);
    await reviewAfterRun(firstTab);
    send();
    // The second tab continues the open review when it mounts.
    const secondTab = await openSecond();
    for (const { agent } of [firstTab, secondTab]) {
      const review = agent.store.state;
      if (review.status !== "reviewing") {
        throw new Error("A tab has no review");
      }
      decideInEach(agent, review.areas);
    }
    send();
    return firstTab;
  }

  const withoutFirstParagraph = "# Title\n\nSecond paragraph.";

  it("accepts a new block in the two tabs: the main document has the block one time", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { mainTexts } = await bothDecide(
      { setupEditor, onTestFinished },
      rewrite("# Title\n\nFirst paragraph.\n\nSecond paragraph.\n\nNew."),
      (agent, areas) => agent.accept(areas[0]),
    );

    expect(mainTexts()).toEqual([...first, "New."]);
  });

  it("accepts the new place of a moved block in the two tabs: the main document has the block one time at its new place", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { mainTexts } = await bothDecide(
      { setupEditor, onTestFinished },
      rewrite("# Title\n\nSecond paragraph.\n\nFirst paragraph."),
      (agent, areas) => agent.accept(areas[0]),
    );

    // The old place of the block is still an area.
    expect(mainTexts()).toEqual([
      "Title",
      "Second paragraph.",
      "First paragraph.",
      "Second paragraph.",
    ]);
  });

  // The three tests below fail: a known limit, until Yjs has revertible
  // deletions (see `decideArea` in `decisions.ts`). The reject of Yjs for
  // text and "Reject all" of Yjs insert a copy, and the reject of Yjs for a
  // block removes the block from the main document. Each tab makes its own
  // copy, and Yjs keeps the two copies. After two copies of a block, the
  // main document has two blocks with one ID, and the lens throws for the
  // next tool call of the agent.
  // AGENT-REVIEW (medium): `it.fails` passes on each failure, also on a throw
  // in the setup: these tests do not keep the wrong state of today (the
  // doubled text is only in a comment), and a worse behavior still passes.
  // Repair (small): normal tests named "KNOWN: ..." that assert the wrong
  // state of today. No test covers the idle tab (see the AGENT-REVIEW
  // comment at `startReview` in `branch.ts`).
  it.fails("KNOWN: rejects a removed block in the two tabs: the main document has the block one time", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { mainTexts } = await bothDecide(
      { setupEditor, onTestFinished },
      rewrite(withoutFirstParagraph),
      (agent, areas) => agent.reject(areas[0]),
    );

    // The main document does not have the first paragraph: the reject of
    // Yjs removes it.
    expect(mainTexts()).toEqual(first);
  });

  it.fails("KNOWN: rejects all in the two tabs: the main document has a removed block one time", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { mainTexts } = await bothDecide(
      { setupEditor, onTestFinished },
      rewrite(withoutFirstParagraph),
      (agent) => agent.rejectAll(),
    );

    expect(mainTexts()).toEqual(first);
  });

  it.fails("KNOWN: rejects removed text in the two tabs: the main document has the text one time", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { mainTexts } = await bothDecide(
      { setupEditor, onTestFinished },
      [edit("First paragraph.", "First.", ""), textAnswer("Done.")],
      (agent, areas) => agent.reject(areas[0]),
    );

    // The first paragraph is "First paragraph paragraph.".
    expect(mainTexts()).toEqual(first);
  });
});

describe("YjsDocumentAgentExtension: a new block and a removed block", () => {
  // For Yjs, a new block and a removed block are one suggestion each: the
  // block, not its text. Such a block is one change of the review, and
  // blocks of this kind with nothing between them are one area.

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

  // Fails until Yjs has revertible deletions: the reject of Yjs removes
  // the block from the main document too (see `decideArea`).
  it.fails("KNOWN: rejects the area of a removed block: the two documents have the block, with its ID, and the review ends", async ({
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
    expect(hasOpenSuggestion(editor)).toBe(false);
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

  // Fails until Yjs has revertible deletions: the reject of Yjs removes
  // the block from the main document too (see `decideArea`).
  it.fails("KNOWN: gives new blocks and removed blocks with nothing between them one area: a reject gives the blocks of the main document again", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { editor, agent, chat, mainTexts, suggestionTexts } = await setup(
      { setupEditor, onTestFinished },
      rewrite("# Title\n\nAlpha\n\nBeta"),
    );
    const review = await reviewAfterRun({ agent, chat });
    expect(suggestionTexts()).toEqual(["Title", "Alpha", "Beta"]);
    // The editor shows the two removed paragraphs, then the two new
    // blocks: the last block of the area is the last new block.
    expect(review.areas).toEqual([
      { id: 1, reasons: [], lastBlockId: editor.document[4].id },
    ]);

    expect(agent.reject(review.areas[0])).toEqual({});

    expect(suggestionTexts()).toEqual(first);
    expect(mainTexts()).toEqual(first);
    expect(agent.store.state).toEqual({ status: "idle" });
    expect(hasOpenSuggestion(editor)).toBe(false);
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

  // Fails until Yjs has revertible deletions: the reject of Yjs removes
  // the block from the main document too (see `decideArea`).
  it.fails("KNOWN: rejects the removal of a block in a block: the block stays in its block", async ({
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
    expect(hasOpenSuggestion(editor)).toBe(false);
  });
});

describe("YjsDocumentAgentExtension: a change of a block that Yjs shows as a removed block and a new block", () => {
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

  // Fails until Yjs has revertible deletions: the reject of Yjs removes
  // the block from the main document too, also for a change of a block
  // type (see `decideArea`).
  it.fails("KNOWN: rejects a change of a block type: the block keeps its type and its ID", async ({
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
    expect(hasOpenSuggestion(editor)).toBe(false);
  });

  // Fails until Yjs has revertible deletions: the reject of Yjs removes
  // the block from the main document too, also at the old place of a moved
  // block (see `decideArea`).
  it.fails("KNOWN: gives a moved block two areas: a reject of the removal keeps the block at its old place", async ({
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

  // Fails today: the reject of Yjs removes the block from the main document
  // too, also at the old place of a moved block (see `decideArea`). With
  // the revertible deletions, it fails at the check of the IDs: the accept
  // of Yjs gives the new place the ID of the old place.
  it.fails("KNOWN: accepts the new place of a moved block while its old place is open: the main document has no two blocks with one ID", async ({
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

describe("YjsDocumentAgentExtension: a row and a column of a table", () => {
  // For Yjs, a new row and a removed row of a table are one suggestion
  // each: the row. Such a row is one change of the review, as a new block
  // and a removed block are.

  const two = [
    ["A", "B"],
    ["C", "D"],
  ];
  const three = [...two, ["E", "F"]];
  const one = [["A", "B"]];

  /**
   * An editor with the open review of one tool call: the table had the
   * rows `two`, and the agent gave it `rows`.
   */
  async function reviewOfRows(
    fixtures: Parameters<typeof yjsReviewerOn>[0],
    rows: string[][],
  ) {
    const documents = yjsDocumentsOf([
      { id: "title", type: "heading", content: "Title" },
      tableOf(two),
    ]);
    await earlierToolCall(documents, ([title]) => [title, tableOf(rows)]);
    // The review of the earlier tool call continues when the editor mounts.
    const reviewer = await yjsReviewerOn(fixtures, documents, []);
    const review = reviewer.agent.store.state;
    if (review.status !== "reviewing") {
      throw new Error("The change of the table is no review");
    }
    return {
      ...reviewer,
      areas: review.areas,
      mainRows: () => rowsOf(reviewer.mainBlocks()),
      suggestionRows: () => rowsOf(reviewer.suggestionBlocks()),
    };
  }

  it("gives a new row one area, with the reason of its tool call: an accept gives the main document the row", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { agent, areas, mainRows } = await reviewOfRows(
      { setupEditor, onTestFinished },
      three,
    );
    expect(areas).toEqual([
      { id: 1, reasons: ["An earlier run."], lastBlockId: "table" },
    ]);

    expect(agent.accept(areas[0])).toEqual({});

    expect(mainRows()).toEqual(three);
    expect(agent.store.state).toEqual({ status: "idle" });
  });

  it("rejects the area of a new row: the suggestion document does not have the row", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { editor, agent, areas, mainRows, suggestionRows } =
      await reviewOfRows({ setupEditor, onTestFinished }, three);

    expect(agent.reject(areas[0])).toEqual({});

    expect(suggestionRows()).toEqual(two);
    expect(mainRows()).toEqual(two);
    expect(agent.store.state).toEqual({ status: "idle" });
    expect(hasOpenSuggestion(editor)).toBe(false);
  });

  it("gives a new row without text an area: an accept gives the main document the row", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const withEmptyRow = [...two, ["", ""]];
    const { agent, areas, mainRows } = await reviewOfRows(
      { setupEditor, onTestFinished },
      withEmptyRow,
    );
    expect(areas).toHaveLength(1);

    expect(agent.accept(areas[0])).toEqual({});

    expect(mainRows()).toEqual(withEmptyRow);
    expect(agent.store.state).toEqual({ status: "idle" });
  });

  it("accepts the area of a removed row: the main document does not have the row", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { agent, areas, mainRows } = await reviewOfRows(
      { setupEditor, onTestFinished },
      one,
    );
    expect(areas).toEqual([
      { id: 1, reasons: ["An earlier run."], lastBlockId: "table" },
    ]);

    expect(agent.accept(areas[0])).toEqual({});

    expect(mainRows()).toEqual(one);
    expect(agent.store.state).toEqual({ status: "idle" });
  });

  // Fails until Yjs has revertible deletions: the reject of Yjs gives the
  // two documents a row without text (see `decideArea`).
  it.fails("KNOWN: rejects the area of a removed row: the two documents have the row", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { agent, areas, mainRows, suggestionRows } = await reviewOfRows(
      { setupEditor, onTestFinished },
      one,
    );

    agent.reject(areas[0]);

    expect(mainRows()).toEqual(two);
    expect(suggestionRows()).toEqual(two);
  });

  // The two tests below fail: a known limit. A new column is a new cell in
  // each row, and a cell is no change of the review: only its text is an
  // area (see the `FUTURE:` comment at `changesOf` in `suggestions.ts`). An
  // accept of such an area changes nothing, and a reject removes only the
  // text of the cell.
  const withColumn = [
    ["A", "B", "X"],
    ["C", "D", "Y"],
  ];

  /** Makes the decision on the last area of the review, `times` times or until the review has no area. */
  function decideLastArea(
    agent: Awaited<ReturnType<typeof setup>>["agent"],
    decision: "accept" | "reject",
    times: number,
  ) {
    for (let done = 0; done < times; done += 1) {
      const review = agent.store.state;
      const last =
        review.status === "reviewing" ? review.areas.at(-1) : undefined;
      if (last === undefined) {
        return;
      }
      agent[decision](last);
    }
  }

  it.fails("KNOWN: accepts each area of a new column: the main document gets the column", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { agent, areas, mainRows } = await reviewOfRows(
      { setupEditor, onTestFinished },
      withColumn,
    );

    decideLastArea(agent, "accept", areas.length);

    // The main document has no new cell.
    expect(mainRows()).toEqual(withColumn);
  });

  it.fails("KNOWN: rejects each area of a new column: the suggestion document does not have the column", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { agent, areas, suggestionRows } = await reviewOfRows(
      { setupEditor, onTestFinished },
      withColumn,
    );

    decideLastArea(agent, "reject", areas.length);

    // The suggestion document has a new cell without text in each row.
    expect(suggestionRows()).toEqual(two);
  });
});
