import { BlockNoteEditor, UnreachableCaseError } from "@blocknote/core";
import { en } from "@blocknote/core/locales";
import { withCollaboration } from "@blocknote/core/y";
import { markdownToolkitImplementation } from "@blocknote/xl-ai-lenses";
import type { DocumentAgent } from "@blocknote/xl-ai-lenses/client";
import { en as aiEn } from "@blocknote/xl-ai-lenses/locales";
import { AIMenuExtension } from "@blocknote/xl-ai-lenses/react";
import {
  agentSuggestionClassName,
  YjsDocumentAgentExtension,
} from "@blocknote/xl-ai-lenses/y";

import { AgentExtension, DIRECT, YJS_USER } from "./config.js";
import { createDocumentSaver, type StoredDocument } from "./documentStore.js";
import { initialContent } from "./initialContent.js";
import type { YhubDocuments } from "./yhub.js";

// The editor of the page with the document agent extension, for each kind
// of document: a document of the AI server with its proposal (the proposal
// mode), or the documents of YHub (the Yjs mode).

/** The document of the page, as the load gives it to the editor. */
export type PageDocument =
  | {
      /** A document of the AI server (see `documentStore.ts`). */
      store: "ai-server";
      /** The address of the document on the server. */
      url: string;
      /** The saved document with its proposal, or `undefined` for a new document. */
      stored: StoredDocument | undefined;
    }
  | {
      /** The documents of YHub (see `yhub.ts`). */
      store: "yhub";
      documents: YhubDocuments;
    };

/** The editor of the page, and its document agent extension. */
export type PageEditor = {
  editor: BlockNoteEditor<any, any, any>;
  agent: DocumentAgent;
};

/**
 * Makes the editor of the page for its document. The extension continues a
 * kept review itself.
 */
export function createEditor(document: PageDocument): PageEditor {
  switch (document.store) {
    case "ai-server":
      return createServerDocumentEditor(document.url, document.stored);
    case "yhub":
      return createYhubEditor(document.documents);
    default:
      throw new UnreachableCaseError(document);
  }
}

/**
 * Makes the editor on a document of the AI server: the saved document is
 * the first content of the editor, and the extension gets the saved
 * proposal as its initial proposal. The page saves the two as one value
 * after each change: an edit of the user after a delay.
 */
function createServerDocumentEditor(
  url: string,
  loaded: StoredDocument | undefined,
): PageEditor {
  /** The newest proposal: the extension gives it to the page after each entry. */
  let proposal = loaded?.proposal;
  const save = createDocumentSaver(url);

  const editor = BlockNoteEditor.create({
    // The saved document has the IDs of its blocks, and the saved proposal
    // names the blocks by these IDs.
    initialContent: loaded?.document ?? initialContent,
    // The texts of the AI menu and of the review panel.
    dictionary: { ...en, ai: aiEn },
    extensions: [
      AgentExtension({
        // The implementation of the toolkit: the part that the editor runs.
        // The chat route gives the model the definition of the same toolkit
        // (`markdownToolkitDefinition`).
        toolkit: markdownToolkitImplementation,
        initialProposal: proposal,
        // A tool call of the agent waits for this promise: the chat sends
        // the next request of the run after the save of its change (see
        // `createAgentChat`).
        saveProposal(next) {
          proposal = next;
          return keepDocument();
        },
        acceptAtOnce: DIRECT,
      }),
      AIMenuExtension(),
    ],
  });
  const agent = agentOf(editor.getExtension(AgentExtension));

  /** The save of an edit of the user that waits for the end of the delay. */
  let delayedSave: ReturnType<typeof setTimeout> | undefined;

  /**
   * Saves the document and the proposal as one value, in one write. The
   * promise ends when the save ended.
   */
  async function keepDocument(): Promise<void> {
    await save({
      // Not `editor.document`: during a review that document has the
      // suggestions of the agent.
      // TODO YED: discuss with Nick
      // What do we want editor.document to be?
      // ideas:
      // - always the mainDocument, and have editor.documentWithSuggestions for the review mode or sth
      // - always the mainDocument, and create a completely new editor for suggestions?
      // - ...
      document: agent.mainDocument(),
      proposal,
    });
  }

  // An edit of the user between two reviews changes only the document. The
  // page saves it after a delay with no new edit: one save for a word, not
  // one for each letter. During a review, the document changes only with an
  // accept, and the page gets the proposal with that accept directly after
  // it: that write has the two.
  editor.onChange(() => {
    if (agent.store.state.status === "idle") {
      clearTimeout(delayedSave);
      // No wait: a save that does not arrive goes with the next save.
      delayedSave = setTimeout(() => void keepDocument(), SAVE_DELAY_MS);
    }
  });

  return { editor, agent };
}

/** The time with no new edit of the user before the page saves the document. */
const SAVE_DELAY_MS = 500;

/**
 * Makes the editor on the documents of YHub. YHub keeps the document and
 * the suggestions of the agent, thus the page saves nothing.
 */
function createYhubEditor(documents: YhubDocuments): PageEditor {
  const editor = BlockNoteEditor.create(
    withCollaboration({
      dictionary: { ...en, ai: aiEn },
      extensions: [
        YjsDocumentAgentExtension({
          // The same toolkit as in the other modes.
          toolkit: markdownToolkitImplementation,
          fragment: documents.fragment,
          suggestionDoc: documents.suggestionDoc,
          agentChanges: documents.agentChanges,
          acceptAtOnce: DIRECT,
        }),
        AIMenuExtension(),
      ],
      collaboration: {
        fragment: documents.fragment,
        suggestionDoc: documents.suggestionDoc,
        renderer: documents.renderer,
        provider: documents.provider,
        user: YJS_USER,
        getAttributionMarkClassName: agentSuggestionClassName,
      },
    }),
  );
  return {
    editor,
    agent: agentOf(editor.getExtension(YjsDocumentAgentExtension)),
  };
}

/**
 * The document agent extension of the editor. Throws if the editor does not
 * have it: a fault of the page.
 */
function agentOf<Agent>(agent: Agent | undefined): Agent {
  if (agent === undefined) {
    throw new Error("The editor does not have the document agent extension");
  }
  return agent;
}
