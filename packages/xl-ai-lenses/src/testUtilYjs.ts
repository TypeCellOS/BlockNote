import {
  type Block,
  BlockNoteEditor,
  type PartialBlock,
} from "@blocknote/core";
import {
  blocksToYDoc,
  SuggestionsExtension,
  withCollaboration,
  yfragmentToBlocks,
} from "@blocknote/core/y";
import { computeOperations } from "@blocknote/xl-ai/text-lens";
import * as Y from "@y/y";
import { MockLanguageModelV4 } from "ai/test";
import type { TestContext } from "vite-plus/test";

import type { SetupEditor } from "../../../tests/src/commands/browser/setupEditor.js";
import type { DocumentAgent } from "./client/index.js";
import { createSuggestionTarget } from "./client/y/target.js";
import {
  type AgentChanges,
  agentSuggestionClassName,
  localAgentChanges,
  YjsDocumentAgentExtension,
} from "./client/y/index.js";
import { testDocument, textsOf, valid } from "./testUtil.js";
import { appChat, type textAnswer, transportOf } from "./testUtilChat.js";
import {
  markdownToolImplementations,
  markdownToolkitImplementation,
} from "./markdown/index.js";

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
 * The main document with these blocks, its suggestion document, the
 * attributions and the changes of the agent, as an app makes them.
 */
export function yjsDocumentsOf(blocks: PartialBlock[]): YjsDocuments {
  const main = blocksToYDoc(BlockNoteEditor.create(), blocks, FRAGMENT);
  const suggestionDoc = new Y.Doc({ isSuggestionDoc: true });
  Y.applyUpdateV2(suggestionDoc, Y.encodeStateAsUpdateV2(main));
  const attributions = Y.createContentMap();
  const agentChanges = localAgentChanges(suggestionDoc, attributions, "agent");
  return { main, suggestionDoc, attributions, agentChanges };
}

/**
 * The documents of the test document (see `yjsDocumentsOf`). `suggested`
 * are the texts that the agent wrote into the blocks of the suggestion
 * document in an earlier session of the editor, with the reason "An
 * earlier run.". The attributions keep them, as the attributions that an
 * app saves.
 */
export async function yjsDocuments(
  suggested?: string[],
): Promise<YjsDocuments> {
  const documents = yjsDocumentsOf(testDocument);
  if (suggested !== undefined) {
    await earlierToolCall(documents, (blocks) =>
      blocks.map((block, index) => ({ ...block, content: suggested[index] })),
    );
  }
  return documents;
}

/**
 * A tool call of the agent on the documents without a chat, as in an
 * earlier session of the editor: the document that the agent reads gets
 * the blocks that `change` gives for its blocks. The tool call has the
 * reason "An earlier run.".
 */
export async function earlierToolCall(
  { suggestionDoc, agentChanges }: YjsDocuments,
  change: (blocks: Block<any, any, any>[]) => PartialBlock<any, any, any>[],
): Promise<void> {
  await createSuggestionTarget(
    BlockNoteEditor.create(),
    suggestionDoc.get(FRAGMENT),
    agentChanges,
  ).step(
    (working) => ({
      change: {
        operations: valid(
          computeOperations(working, { document: change(working.document) }),
        ).operations,
        reason: "An earlier run.",
      },
      output: () => undefined,
    }),
    "earlier-call",
  );
}

/**
 * A tool call of the agent of a tab, on the target of its extension: the
 * agent changes the blocks of the document that it reads with `change`.
 */
export async function tabToolCall(
  agent: Pick<DocumentAgent, "target">,
  change: (blocks: Block<any, any, any>[]) => PartialBlock<any, any, any>[],
): Promise<void> {
  await agent.target.step(
    (document) => ({
      change: {
        operations: valid(
          computeOperations(document, {
            document: change(document.document),
          }),
        ).operations,
        reason: "A run of this tab.",
      },
      output: () => undefined,
    }),
    "tab-call",
  );
}

/**
 * The documents as a page gets them when it loads again: new documents
 * with the same content (as from a provider), and the attributions that
 * the app saved.
 */
function loadedAgain(before: YjsDocuments): YjsDocuments {
  const main = new Y.Doc();
  Y.applyUpdateV2(main, Y.encodeStateAsUpdateV2(before.main));
  const suggestionDoc = new Y.Doc({ isSuggestionDoc: true });
  Y.applyUpdateV2(suggestionDoc, Y.encodeStateAsUpdateV2(before.suggestionDoc));
  const { attributions } = before;
  const agentChanges = localAgentChanges(suggestionDoc, attributions, "agent");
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
    documents,
    mainBlocks: () => yfragmentToBlocks(editor, main.get(FRAGMENT)),
    suggestionBlocks: () =>
      yfragmentToBlocks(editor, suggestionDoc.get(FRAGMENT)),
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

/**
 * Gives each update of one document to the other document, and back, as
 * the provider of a shared document does. `deliver` gets each update as a
 * function that applies it, and calls that function at once or later.
 */
function relay(one: Y.Doc, other: Y.Doc, deliver: (apply: () => void) => void) {
  const origin = { relay: true };
  for (const [from, to] of [
    [one, other],
    [other, one],
  ] as const) {
    from.on("updateV2", (update: Uint8Array, updateOrigin: unknown) => {
      if (updateOrigin !== origin) {
        deliver(() => Y.applyUpdateV2(to, update, origin));
      }
    });
  }
}

/** Two tabs of a shared document (see `yjsTwoTabs`), with `deliver` of `relay`. */
async function twoTabs(
  fixtures: Fixtures,
  answers: ReturnType<typeof textAnswer>[],
  deliver: (apply: () => void) => void,
) {
  const first = await yjsReviewer(fixtures, answers);
  const second = loadedAgain(first.documents);
  relay(first.documents.main, second.main, deliver);
  relay(first.documents.suggestionDoc, second.suggestionDoc, deliver);
  return {
    first,
    openSecond: () => yjsReviewerOn(fixtures, second, []),
  };
}

/**
 * Two tabs of a shared document: the first tab has an editor with the
 * extension of the Yjs 14 mode and a chat whose model gives `answers`. The
 * second tab has its own documents, and each update of a document goes to
 * the same document of the other tab, as through a provider. The tabs share
 * the attributions, as an app that syncs them. `openSecond` makes the editor
 * of the second tab, for example after a run in the first tab.
 */
export function yjsTwoTabs(
  fixtures: Fixtures,
  answers: ReturnType<typeof textAnswer>[],
) {
  return twoTabs(fixtures, answers, (apply) => apply());
}

/**
 * Two tabs as `yjsTwoTabs` gives them, on a slow network: each update of a
 * document waits, and `send` gives each waiting update to the other tab.
 * Thus a test can make a decision in each tab before the decision of the
 * other tab arrives.
 */
export async function yjsTwoSlowTabs(
  fixtures: Fixtures,
  answers: ReturnType<typeof textAnswer>[],
) {
  const waiting: (() => void)[] = [];
  const tabs = await twoTabs(fixtures, answers, (apply) => {
    waiting.push(apply);
  });
  return {
    ...tabs,
    send: () => {
      for (const apply of waiting.splice(0)) {
        apply();
      }
    },
  };
}

/**
 * True if the editor shows a suggestion when it shows the suggestion
 * document: the main document does not have each change of the suggestion
 * document. For an editor without an open review: blocks that are equal do
 * not show it, because a copy of a block has the ID of the block.
 */
export function hasOpenSuggestion(
  editor: BlockNoteEditor<any, any, any>,
): boolean {
  const suggestions = editor.getExtension(SuggestionsExtension);
  if (suggestions === undefined) {
    throw new Error("The editor has no suggestions extension");
  }
  suggestions.enableSuggestions();
  const open = suggestions.checkUnresolvedSuggestions();
  suggestions.disableSuggestions();
  return open;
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
