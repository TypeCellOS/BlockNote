import type { BlockNoteEditor } from "@blocknote/core";
import { useStore } from "@blocknote/react";

import type { DocumentAgent } from "../../client/index.js";

// Each mode has its own document agent extension: the proposal (with two
// displays) and the Yjs 14 mode. The UI works with each one. It finds the
// extension by its key, which each mode has: thus the UI does not load the
// entry point of a mode that the app does not use.

/**
 * The document agent of an editor and its state, for a component: the
 * extension of each mode. Throws if the editor has none: the app did not
 * add a document agent extension to the editor.
 */
export function useDocumentAgent(editor: BlockNoteEditor<any, any, any>) {
  const agent = documentAgentOf(editor);
  const state = useStore(agent.store);
  return { agent, state };
}

/**
 * The document agent extension of an editor, of each mode. Throws if the
 * editor has none: the app did not add a document agent extension to the
 * editor.
 */
export function documentAgentOf(
  editor: BlockNoteEditor<any, any, any>,
): DocumentAgent {
  const agent = editor.getExtension<DocumentAgent>("documentAgent");
  if (agent === undefined) {
    throw new Error(
      "The editor has no document agent extension: add the extension of a mode (for example DocumentAgentExtension) to its extensions",
    );
  }
  return agent;
}
