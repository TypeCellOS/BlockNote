import type { BlockNoteEditor } from "@blocknote/core";
import { useStore } from "@blocknote/react";

import {
  DocumentAgentExtension,
  MarkedViewDocumentAgentExtension,
} from "../../client/index.js";

// The package has two document agent extensions for the proposal, one for
// each display of the changes. The UI works with either one. One of the two
// displays goes away in a later version: then `DocumentAgentExtension` is
// sufficient, and this file goes.

/**
 * The document agent of an editor and its state, for a component: the
 * extension with either display. Throws if the editor has none: the app
 * did not add a document agent extension to the editor.
 */
export function useDocumentAgent(editor: BlockNoteEditor<any, any, any>) {
  const agent = documentAgentOf(editor);
  const state = useStore(agent.store);
  return { agent, state };
}

/**
 * The document agent extension of an editor, with either display. Throws
 * if the editor has none: the app did not add a document agent extension
 * to the editor.
 */
export function documentAgentOf(editor: BlockNoteEditor<any, any, any>) {
  const agent =
    editor.getExtension(DocumentAgentExtension) ??
    editor.getExtension(MarkedViewDocumentAgentExtension);
  if (agent === undefined) {
    throw new Error(
      "The editor has no document agent extension: add DocumentAgentExtension or MarkedViewDocumentAgentExtension to its extensions",
    );
  }
  return agent;
}
