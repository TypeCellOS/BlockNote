import { BlockNoteEditor } from "@blocknote/core";
import {
  blocksToYDoc,
  withCollaboration,
  yfragmentToBlocks,
} from "@blocknote/core/y";
import { updateYDoc } from "@blocknote/xl-ai/text-lens/y";
import * as Y from "@y/y";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, type TestContext } from "vite-plus/test";

import type { SetupEditor } from "../../../../../tests/src/commands/browser/setupEditor.js";
import { testDocument, textsOf, valid } from "../../testUtil.js";
import {
  appChat,
  textAnswer,
  titleEdit,
  toolCallsAnswer,
  transportOf,
} from "../../testUtilChat.js";
import { markdownToolkitImplementation, markdownToolImplementations } from "../../markdown/index.js";
import { YjsDocumentAgentExtension } from "./branch.js";
import { agentSuggestionClassName } from "./look.js";
import { agentTransactionOrigin } from "./target.js";

// The document agent on a document of Yjs 14: the extension with the branch
// of the suggestion document in a mounted editor, a chat with a mock model,
// and the decisions of Yjs. The app part (the attributions and the renderer
// of the two documents) is in `documents`.

const FRAGMENT = "doc";

type Fixtures = {
  setupEditor: SetupEditor;
  onTestFinished: TestContext["onTestFinished"];
};

/**
 * Records each change of `agentTransactionOrigin` in the document as a
 * change of the agent user, as an app does.
 */
function attributeAgentChanges(doc: Y.Doc): Y.ContentMap {
  const attributions = Y.createContentMap();
  doc.on("beforeObserverCalls", (tr) => {
    if (tr.origin !== agentTransactionOrigin) {
      return;
    }
    if (!tr.insertSet.isEmpty()) {
      Y.insertIntoIdMap(
        attributions.inserts,
        Y.createIdMapFromIdSet(tr.insertSet, [
          Y.createContentAttribute("insert", "agent"),
        ]),
      );
    }
    if (!tr.deleteSet.isEmpty()) {
      Y.insertIntoIdMap(
        attributions.deletes,
        Y.createIdMapFromIdSet(tr.deleteSet, [
          Y.createContentAttribute("delete", "agent"),
        ]),
      );
    }
  });
  return attributions;
}

/**
 * The main document with the test document, its suggestion document, and
 * the renderer of the two. `suggested` are the texts that the agent wrote
 * into the blocks of the suggestion document in an earlier session of the
 * editor.
 */
function documents(
  onTestFinished: Fixtures["onTestFinished"],
  suggested: string[] | undefined,
) {
  const seed = BlockNoteEditor.create();
  const main = blocksToYDoc(seed, testDocument, FRAGMENT);
  const suggestionDoc = new Y.Doc({ isSuggestionDoc: true });
  Y.applyUpdate(suggestionDoc, Y.encodeStateAsUpdate(main));
  const attributions = attributeAgentChanges(suggestionDoc);
  if (suggested !== undefined) {
    const fragment = suggestionDoc.get(FRAGMENT);
    const document = yfragmentToBlocks(seed, fragment).map((block, index) => ({
      ...block,
      content: suggested[index],
    }));
    suggestionDoc.transact(() => {
      valid(updateYDoc(seed, fragment, { document }));
    }, agentTransactionOrigin);
  }
  // The renderer reads the difference of the two documents when it starts.
  const renderer = Y.createDiffRenderer(main, suggestionDoc, { attributions });
  onTestFinished(() => {
    renderer.destroy();
    suggestionDoc.destroy();
    main.destroy();
  });
  return { fragment: main.get(FRAGMENT), suggestionDoc, renderer };
}

/**
 * An editor on the main document with the extension of the Yjs 14 mode,
 * and a chat whose model gives `answers`.
 */
async function setup(
  { setupEditor, onTestFinished }: Fixtures,
  answers: ReturnType<typeof textAnswer>[],
  suggested?: string[],
) {
  const { fragment, suggestionDoc, renderer } = documents(
    onTestFinished,
    suggested,
  );
  const { editor } = await setupEditor({
    mountType: "dom",
    ...withCollaboration({
      extensions: [
        YjsDocumentAgentExtension({
          fragment,
          suggestionDoc,
          toolkit: markdownToolkitImplementation,
        }),
      ],
      collaboration: {
        fragment,
        suggestionDoc,
        renderer,
        provider: undefined,
        user: { name: "User", color: "#000000" },
        getAttributionMarkClassName: agentSuggestionClassName,
      },
    }),
  });
  const agent = editor.getExtension(YjsDocumentAgentExtension);
  if (agent === undefined) {
    throw new Error("The editor has no document agent extension");
  }
  const model = new MockLanguageModelV4({ doStream: answers });
  const chat = appChat(agent.target, transportOf(model), {
    tools: markdownToolImplementations,
  });
  return {
    editor,
    agent,
    chat,
    mainTexts: () => textsOf(yfragmentToBlocks(editor, fragment)),
    suggestionTexts: () =>
      textsOf(yfragmentToBlocks(editor, suggestionDoc.get(FRAGMENT))),
  };
}

/** A model that changes the title and the second paragraph: two areas. */
function twoChanges() {
  return [
    titleEdit("Title", "New title"),
    titleEdit("Second paragraph.", "Second text."),
    textAnswer("Done."),
  ];
}

const first = ["Title", "First paragraph.", "Second paragraph."];
const changed = ["New title", "First paragraph.", "Second text."];

/** Sends a request, and gives the state of the review after the run. */
async function reviewAfterRun({
  agent,
  chat,
}: Pick<Awaited<ReturnType<typeof setup>>, "agent" | "chat">) {
  await agent.send(chat, { text: "Change the text." });
  const state = agent.store.state;
  if (state.status !== "reviewing") {
    throw new Error(`No review is open after the run: ${state.status}`);
  }
  return state;
}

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
    expect(review.areas).toEqual([
      { id: 1, reasons: [], lastBlockId: "title" },
      { id: 2, reasons: [], lastBlockId: "p2" },
    ]);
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
      areas: [{ id: 1, reasons: [], lastBlockId: "p2" }],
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
        { id: 1, reasons: [], lastBlockId: "title" },
        { id: 2, reasons: [], lastBlockId: "p2" },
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
