import { BlockNoteEditor } from "@blocknote/core";
import {
  blocksToYDoc,
  withCollaboration,
  yfragmentToBlocks,
} from "@blocknote/core/y";
import * as Y from "@y/y";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, type TestContext } from "vite-plus/test";

import type { SetupEditor } from "../../../../../tests/src/commands/browser/setupEditor.js";
import { operationsForTexts, testDocument, textsOf } from "../../testUtil.js";
import {
  appChat,
  textAnswer,
  toolCallsAnswer,
  transportOf,
} from "../../testUtilChat.js";
import { edit } from "../../testUtilReview.js";
import { markdownToolkitImplementation, markdownToolImplementations } from "../../markdown/index.js";
import { recordAgentChanges } from "./attributions.js";
import { YjsDocumentAgentExtension } from "./branch.js";
import { agentSuggestionClassName } from "./look.js";
import { createSuggestionTarget } from "./target.js";

// The document agent on a document of Yjs 14: the extension with the branch
// of the suggestion document in a mounted editor, a chat with a mock model,
// and the decisions of Yjs. The part of the app (the documents, the
// attributions and the renderer of the two documents) is in `documents` and
// `reviewerOn`.

const FRAGMENT = "doc";

type Fixtures = {
  setupEditor: SetupEditor;
  onTestFinished: TestContext["onTestFinished"];
};

/** The documents of an app: the main document, its suggestion document, and the attributions of the suggestion document. */
type Documents = {
  main: Y.Doc;
  suggestionDoc: Y.Doc;
  attributions: Y.ContentMap;
};

/**
 * The main document with the test document, its suggestion document and
 * the attributions, as an app makes them. `suggested` are the texts that
 * the agent wrote into the blocks of the suggestion document in an earlier
 * session of the editor, with the reason "An earlier run.". The
 * attributions keep them, as the attributions that an app saves.
 */
async function documents(suggested: string[] | undefined): Promise<Documents> {
  const seed = BlockNoteEditor.create();
  const main = blocksToYDoc(seed, testDocument, FRAGMENT);
  const suggestionDoc = new Y.Doc({ isSuggestionDoc: true });
  Y.applyUpdate(suggestionDoc, Y.encodeStateAsUpdate(main));
  const attributions = Y.createContentMap();
  recordAgentChanges(suggestionDoc, attributions, "agent");
  if (suggested !== undefined) {
    await createSuggestionTarget(seed, suggestionDoc.get(FRAGMENT)).step(
      (working) => ({
        change: {
          operations: operationsForTexts(working, suggested),
          reason: "An earlier run.",
        },
        output: () => undefined,
      }),
      "earlier-call",
    );
  }
  return { main, suggestionDoc, attributions };
}

/**
 * An editor on the documents with the extension of the Yjs 14 mode, and a
 * chat whose model gives `answers`.
 */
async function reviewerOn(
  { setupEditor, onTestFinished }: Fixtures,
  opened: Documents,
  answers: ReturnType<typeof textAnswer>[],
) {
  const { main, suggestionDoc, attributions } = opened;
  const fragment = main.get(FRAGMENT);
  // The renderer reads the difference of the two documents when it starts.
  const renderer = Y.createDiffRenderer(main, suggestionDoc, { attributions });
  onTestFinished(() => {
    renderer.destroy();
    suggestionDoc.destroy();
    main.destroy();
  });
  const { editor } = await setupEditor({
    mountType: "dom",
    ...withCollaboration({
      extensions: [
        YjsDocumentAgentExtension({
          fragment,
          suggestionDoc,
          attributions,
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

/**
 * An editor on new documents with the extension of the Yjs 14 mode, and a
 * chat whose model gives `answers`. `suggested`: see `documents`.
 */
async function setup(
  fixtures: Fixtures,
  answers: ReturnType<typeof textAnswer>[],
  suggested?: string[],
) {
  return reviewerOn(fixtures, await documents(suggested), answers);
}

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
