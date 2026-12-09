import type { BlockNoteEditor } from "@blocknote/core";
import {
  type BlockOperation,
  computeOperations,
  type LensBlock,
} from "@blocknote/xl-ai/text-lens";

import { createProposalEditor } from "./proposal.js";
import type { Proposal } from "./types.js";

/**
 * The changes of a proposal: the operations that change the document of the
 * editor into the proposal document.
 *
 * The caller makes sure that the document is the document that the review
 * expects. Else the comparison shows the change of a different writer as a
 * change of the agent that removes it. With collaboration, the comparison
 * becomes a merge of the lens.
 */
export function proposalChanges(
  editor: BlockNoteEditor<any, any, any>,
  proposal: Proposal,
): BlockOperation[] {
  // A comparison of the two documents, not the operations of the entries.
  // Each entry applies to the document after the entry before it: it can
  // update a block that an earlier entry added. And the display shows the
  // result of all entries: a word that a later entry changes back is not a
  // change.
  //
  // The proposal document comes from the entries, not from the editor of
  // the target: the proposal is the only source. This costs at most 65 ms
  // for each tool call on 12 800 paragraphs (measured on 28 November 2026).
  return operationsTo(
    editor,
    createProposalEditor(editor.schema, proposal).document,
  );
}

/**
 * The operations that change the document of an editor into `document`:
 * a JSON write of the lens. `document` comes from an editor with the same
 * schema, thus it is valid.
 */
export function operationsTo(
  editor: BlockNoteEditor<any, any, any>,
  document: readonly LensBlock[],
): BlockOperation[] {
  const result = computeOperations(editor, { document: [...document] });
  if (result.error !== undefined) {
    throw new Error(`The document is not valid: ${result.error}`);
  }
  return result.operations;
}
