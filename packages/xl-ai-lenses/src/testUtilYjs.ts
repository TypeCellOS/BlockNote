import { BlockNoteEditor } from "@blocknote/core";
import {
  blocksToYDoc,
  withCollaboration,
  yfragmentToBlocks,
} from "@blocknote/core/y";
import * as Y from "@y/y";
import { MockLanguageModelV4 } from "ai/test";
import type { TestContext } from "vite-plus/test";

import type { SetupEditor } from "../../../tests/src/commands/browser/setupEditor.js";
import { createSuggestionTarget } from "./client/y/target.js";
import {
  type AgentChanges,
  agentSuggestionClassName,
  localAgentChanges,
  YjsDocumentAgentExtension,
} from "./client/y/index.js";
import { operationsForTexts, testDocument, textsOf } from "./testUtil.js";
import { appChat, type textAnswer, transportOf } from "./testUtilChat.js";
import { markdownToolkitImplementation, markdownToolImplementations } from "./markdown/index.js";

// The Yjs 14 mode in a test: the documents of an app, and an editor with
// the extension of the mode.

const FRAGMENT = "doc";

/** The fixtures of a test that a Yjs reviewer needs. */
type Fixtures = {
  setupEditor: SetupEditor;
  onTestFinished: TestContext["onTestFinished"];
};

/**
 * The documents of an app that keeps the attributions itself: the main
 * document, its suggestion document, the attributions of the suggestion
 * document, and the changes of the agent in these attributions.
 */
export type YjsDocuments = {
  main: Y.Doc;
  suggestionDoc: Y.Doc;
  attributions: Y.ContentMap;
  agentChanges: AgentChanges;
};

/**
 * The main document with the test document, its suggestion document, the
 * attributions and the changes of the agent, as an app makes them.
 * `suggested` are the texts that the agent wrote into the blocks of the
 * suggestion document in an earlier session of the editor, with the reason
 * "An earlier run.". The attributions keep them, as the attributions that an
 * app saves.
 */
export async function yjsDocuments(
  suggested?: string[],
): Promise<YjsDocuments> {
  const seed = BlockNoteEditor.create();
  const main = blocksToYDoc(seed, testDocument, FRAGMENT);
  const suggestionDoc = new Y.Doc({ isSuggestionDoc: true });
  Y.applyUpdate(suggestionDoc, Y.encodeStateAsUpdate(main));
  const attributions = Y.createContentMap();
  const agentChanges = localAgentChanges(suggestionDoc, attributions, "agent");
  if (suggested !== undefined) {
    await createSuggestionTarget(
      seed,
      suggestionDoc.get(FRAGMENT),
      agentChanges,
    ).step(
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
  return { main, suggestionDoc, attributions, agentChanges };
}

/**
 * The options of an editor on the documents, with the extension of the Yjs
 * 14 mode and the renderer of the two documents.
 */
export function yjsEditorOptions(
  onTestFinished: Fixtures["onTestFinished"],
  { main, suggestionDoc, attributions, agentChanges }: YjsDocuments,
) {
  const fragment = main.get(FRAGMENT);
  // The renderer reads the difference of the two documents when it starts.
  const renderer = Y.createDiffRenderer(main, suggestionDoc, { attributions });
  onTestFinished(() => {
    renderer.destroy();
    suggestionDoc.destroy();
    main.destroy();
  });
  return withCollaboration({
    extensions: [
      YjsDocumentAgentExtension({
        fragment,
        suggestionDoc,
        agentChanges,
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
  });
}

/**
 * The document agent of an editor of the Yjs 14 mode, and a chat whose
 * model gives `answers`.
 */
export function yjsAgentChat(
  editor: BlockNoteEditor<any, any, any>,
  answers: ReturnType<typeof textAnswer>[],
) {
  const agent = editor.getExtension(YjsDocumentAgentExtension);
  if (agent === undefined) {
    throw new Error("The editor has no document agent extension");
  }
  const model = new MockLanguageModelV4({ doStream: answers });
  const chat = appChat(agent.target, transportOf(model), {
    tools: markdownToolImplementations,
  });
  return { agent, chat, model };
}

/**
 * A mounted editor (without a view) on the documents, with the extension
 * of the Yjs 14 mode, and a chat whose model gives `answers`.
 */
export async function yjsReviewerOn(
  { setupEditor, onTestFinished }: Fixtures,
  documents: YjsDocuments,
  answers: ReturnType<typeof textAnswer>[],
) {
  const { editor } = await setupEditor({
    mountType: "dom",
    ...yjsEditorOptions(onTestFinished, documents),
  });
  const { main, suggestionDoc } = documents;
  return {
    editor,
    ...yjsAgentChat(editor, answers),
    mainTexts: () => textsOf(yfragmentToBlocks(editor, main.get(FRAGMENT))),
    suggestionTexts: () =>
      textsOf(yfragmentToBlocks(editor, suggestionDoc.get(FRAGMENT))),
  };
}

/**
 * A mounted editor (without a view) on new documents with the test
 * document, with the extension of the Yjs 14 mode, and a chat whose model
 * gives `answers`. `suggested`: see `yjsDocuments`.
 */
export async function yjsReviewer(
  fixtures: Fixtures,
  answers: ReturnType<typeof textAnswer>[],
  suggested?: string[],
) {
  return yjsReviewerOn(fixtures, await yjsDocuments(suggested), answers);
}

/** Sends a request, and gives the state of the review after the run. */
export async function reviewAfterRun({
  agent,
  chat,
}: Pick<Awaited<ReturnType<typeof yjsReviewer>>, "agent" | "chat">) {
  await agent.send(chat, { text: "Change the text." });
  const state = agent.store.state;
  if (state.status !== "reviewing") {
    throw new Error(`No review is open after the run: ${state.status}`);
  }
  return state;
}
