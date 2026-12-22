import type { BlockNoteEditor } from "@blocknote/core";
import {
  applyOperations,
  type BlockOperation,
} from "@blocknote/xl-ai/text-lens";
import { transformToSuggestionTransaction } from "@handlewithcare/prosemirror-suggest-changes";
import type { EditorState, Transaction } from "prosemirror-state";

import { numberAreas } from "../areas.js";
import { asDisplay, checkCanShowProposal } from "../display.js";

// The marks of the net-difference display: the suggestions of the changes
// from the document of the app to the proposal document, made again from
// these two documents for each display (see `README.md`).

/**
 * Shows the changes of a proposal as suggestion marks: the operations of
 * `proposalChanges`. The editor must not show a proposal now: call
 * `clearProposal` first.
 *
 * Throws if the editor cannot show a proposal (see `checkCanShowProposal`).
 *
 * @internal
 */
export function showProposal(
  editor: BlockNoteEditor<any, any, any>,
  operations: readonly BlockOperation[],
): void {
  checkCanShowProposal(editor);
  if (operations.length === 0) {
    return;
  }
  editor.exec((state, dispatch) => {
    // The lens writes with the smallest steps: an update changes only the
    // changed text, and in each list of blocks, the blocks that stay keep
    // their nodes (see `applyStructure` of the lens). Thus the transform
    // marks only the changed text and the changed blocks. A move is a
    // removal at the old place and an insertion at the new place.
    const tr = displayOf(state, operations);
    asDisplay(tr).setMeta("preventAutolink", true);
    // Keep the selection of the user.
    tr.setSelection(state.selection.map(tr.doc, tr.mapping));
    dispatch?.(tr);
    return true;
  });
}

/**
 * The display of the operations on a state, as a transaction that is not
 * applied: its document has the suggestions, with their areas. The state
 * can be the state of an editor, or a state that is in no editor (see
 * `areasFromLog`).
 *
 * @internal
 */
export function displayOf(
  state: EditorState,
  operations: readonly BlockOperation[],
): Transaction {
  // A transaction that is not applied runs no plugin: `change` has only
  // the steps of the operations.
  const change = state.tr;
  applyOperations(change, operations);
  // A step of the lens can change content that an earlier step of the
  // same transaction changed: a change of style is two mark steps on one
  // range, and a move comes after the change of the text of its block.
  // Release 0.1.8 of the library gives wrong marks to such a step. Our
  // patch of the library has the correction (see `pnpm-workspace.yaml`).
  const tr = transformToSuggestionTransaction(change, state);
  numberAreas(tr);
  return tr;
}
