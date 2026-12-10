import { BlockNoteEditor } from "@blocknote/core";
import { en } from "@blocknote/core/locales";
import { markdownToolkitImplementation } from "@blocknote/xl-ai-lenses";
import { en as aiEn } from "@blocknote/xl-ai-lenses/locales";
import { AIMenuExtension } from "@blocknote/xl-ai-lenses/react";

import { AgentExtension, DIRECT, DOCUMENT_URL } from "./config.js";
import { createDocumentSaver, type StoredDocument } from "./documentStore.js";
import { initialContent } from "./initialContent.js";

// The editor of the page with the document agent extension, and the saves
// of its document and of its open changes.

/**
 * Makes the editor of the page, with the document that the server has (see
 * `documentStore.ts`): the saved document is the first content of the
 * editor, and the extension gets the saved proposal as its initial
 * proposal. The extension continues a kept review itself. The page saves
 * the two as one value after each change: an edit of the user after a
 * delay.
 */
export function createEditor(loaded: StoredDocument | undefined) {
  /** The newest proposal: the extension gives it to the page after each entry. */
  let proposal = loaded?.proposal;
  const saver = createDocumentSaver(DOCUMENT_URL);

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
  const agent = agentOf(editor);

  /** The save of an edit of the user that waits for the end of the delay. */
  let delayedSave: ReturnType<typeof setTimeout> | undefined;

  /**
   * Saves the document and the proposal as one value, in one write. The
   * promise ends when the save ended.
   */
  async function keepDocument(): Promise<void> {
    await saver.save({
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

  return { editor, saver };
}

/** The time with no new edit of the user before the page saves the document. */
const SAVE_DELAY_MS = 500;

/** The document agent extension of the editor of the page. */
export type DocumentAgent = ReturnType<typeof agentOf>;

/** The document agent extension of the editor of the page. */
export function agentOf(editor: BlockNoteEditor<any, any, any>) {
  const agent = editor.getExtension(AgentExtension);
  if (agent === undefined) {
    throw new Error("The editor does not have the document agent extension");
  }
  return agent;
}
