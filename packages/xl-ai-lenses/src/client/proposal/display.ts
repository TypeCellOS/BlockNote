import { type Block, type BlockNoteEditor, docToBlocks } from "@blocknote/core";
import {
  applyOperations,
  type BlockOperation,
} from "@blocknote/xl-ai/text-lens";
import {
  revertSuggestions,
  transformToSuggestionTransaction,
} from "@handlewithcare/prosemirror-suggest-changes";
import type { Node } from "prosemirror-model";
import type { Transaction } from "prosemirror-state";

import { numberAreas, SUGGESTION_MARKS } from "./areas.js";

// The display of a proposal in an editor: the changes show as suggestion
// marks in the document of the editor. The suggestions of an area have the
// number of the area as their ID (see `areas.ts`). The library
// prosemirror-suggest-changes makes the marks and removes them. The
// repository patches its version 0.1.8 with fixes for the attributes of a
// type change and for a decision on one suggestion (see `patchedDependencies`
// in `pnpm-workspace.yaml`).
//
// The display is not a change of the document: it is not a step of the
// undo history, and `editor.onChange` does not see it. The editor must be
// read-only while it shows a proposal, because this code has no rules for
// text that a user types in a suggestion.
//
// The display uses `editor.exec`, not `editor.transact`: in a `transact`,
// its steps would join the change of the document of the outer `transact`
// and its undo step, but `exec` throws there. Also, the library gives its
// own transaction, and its revert is a ProseMirror command.

/**
 * Shows the changes of a proposal as suggestion marks: the operations of
 * `proposalChanges`. The editor must not show a proposal now: call
 * `clearProposal` first.
 *
 * Throws for an editor without the suggestion marks
 * (`DocumentAgentSuggestionMarks`), and for an editor that is bound to a
 * Y.Doc: there, the marks would go into the shared document.
 */
export function showProposal(
  editor: BlockNoteEditor<any, any, any>,
  operations: readonly BlockOperation[],
): void {
  checkCanShowProposal(editor);
  if (hasSuggestions(editor.prosemirrorState.doc)) {
    throw new Error("The editor shows a proposal already");
  }
  if (operations.length === 0) {
    return;
  }
  editor.exec((state, dispatch) => {
    // A transaction that is not applied runs no plugin: `change` has only
    // the steps of the operations.
    const change = state.tr;
    // The lens writes with the smallest steps: an update changes only the
    // changed text, and in each list of blocks, the blocks that stay keep
    // their nodes (see `applyStructure` of the lens). Thus the transform
    // marks only the changed text and the changed blocks. A move is a
    // removal at the old place and an insertion at the new place.
    applyOperations(change, operations);
    const tr = transformToSuggestionTransaction(change, state);
    numberAreas(tr);
    asDisplay(tr).setMeta("preventAutolink", true);
    // Keep the selection of the user.
    tr.setSelection(state.selection.map(tr.doc, tr.mapping));
    dispatch?.(tr);
    return true;
  });
}

/** Removes the display of a proposal. After it, the editor shows its document. */
export function clearProposal(editor: BlockNoteEditor<any, any, any>): void {
  if (hasSuggestions(editor.prosemirrorState.doc)) {
    editor.exec((state, dispatch) =>
      revertSuggestions(state, (tr) => dispatch?.(asDisplay(tr))),
    );
  }
}

/**
 * The document of the editor without the display of a proposal. Use it to
 * save the document while the editor shows a proposal: `editor.document`
 * has no suggestion marks, thus it has the inserted text and the removed
 * text as normal text.
 */
export function mainDocumentOf(
  editor: BlockNoteEditor<any, any, any>,
): Block<any, any, any>[] {
  let doc = editor.prosemirrorState.doc;
  revertSuggestions(editor.prosemirrorState, (tr) => {
    doc = tr.doc;
  });
  return docToBlocks(doc);
}

/**
 * Throws if the editor cannot show a proposal (see `showProposal`): it has
 * no suggestion marks, or it is bound to a Y.Doc.
 *
 * @internal
 */
export function checkCanShowProposal(
  editor: BlockNoteEditor<any, any, any>,
): void {
  for (const name of SUGGESTION_MARKS) {
    if (editor.pmSchema.marks[name] === undefined) {
      throw new Error(
        `The schema of the editor has no mark "${name}". Add DocumentAgentSuggestionMarks to the editor.`,
      );
    }
  }
  // The two Yjs bindings of core each add this extension.
  if (editor.getExtension("collaboration") !== undefined) {
    throw new Error(
      "The editor is bound to a Y.Doc: the suggestion marks of a proposal would go into the shared document",
    );
  }
}

/**
 * Marks a transaction as a change of the display, not of the document:
 * not a step of the undo history, and no `editor.onChange` (`preventUpdate`
 * of Tiptap). Thus an app that saves the document after each change does
 * not save a suggestion.
 */
function asDisplay(tr: Transaction): Transaction {
  return tr.setMeta("addToHistory", false).setMeta("preventUpdate", true);
}

/** Returns true if a node in the document has a suggestion mark. */
function hasSuggestions(doc: Node): boolean {
  let found = false;
  doc.descendants((node) => {
    if (node.marks.some((mark) => SUGGESTION_MARKS.includes(mark.type.name))) {
      found = true;
    }
    return !found;
  });
  return found;
}
