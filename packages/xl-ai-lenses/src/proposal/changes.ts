import type { BlockNoteEditor } from "@blocknote/core";
import {
  type BlockOperation,
  computeOperations,
} from "@blocknote/xl-ai/text-lens";

import { proposalDocument } from "./proposal.js";
import type { Proposal } from "./types.js";

/**
 * The changes of a proposal: the operations that change the document of the
 * editor into the proposal document. Throws if the document is not the
 * origin of the proposal.
 *
 * In the first version, no other writer changes the document during a run
 * and a review. Thus a different document is a defect: the comparison would
 * show the change of the other writer as a change of the agent that removes
 * it. With collaboration, the comparison becomes a merge of the lens.
 */
export function proposalChanges(
  editor: BlockNoteEditor<any, any, any>,
  proposal: Proposal,
): BlockOperation[] {
  if (JSON.stringify(editor.document) !== JSON.stringify(proposal.origin)) {
    throw new Error(
      "The document is not the origin of the proposal: it changed during the run or the review",
    );
  }
  // A comparison of the two documents, not the operations of the batches.
  // Each batch applies to the document after the batch before it: it can
  // update a block that an earlier batch added. And the display shows the
  // result of all batches: a word that a later batch changes back is not a
  // change.
  //
  // The proposal document comes from the batches, not from the editor of
  // the target: the proposal is the only source. This costs at most 65 ms
  // for each tool call on 12 800 paragraphs (measured on 28 November 2026).
  const target = proposalDocument(editor.schema, proposal).document;
  const result = computeOperations(editor, { document: target });
  if (result.error !== undefined) {
    // The proposal document is the document of an editor with this schema.
    throw new Error(`The proposal document is not valid: ${result.error}`);
  }
  return result.operations;
}
