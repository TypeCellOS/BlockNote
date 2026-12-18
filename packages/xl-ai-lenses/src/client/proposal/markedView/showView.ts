import type { BlockNoteEditor } from "@blocknote/core";
import { revertSuggestions } from "@handlewithcare/prosemirror-suggest-changes";
import type { Node } from "prosemirror-model";
import { EditorState, type Transaction } from "prosemirror-state";

import { asDisplay, clearProposal } from "../display.js";

/**
 * Shows a marked view (its document) in the editor. The editor must show
 * the document of the app of the view, with or without an earlier view.
 *
 * @internal
 */
export function showView(
  editor: BlockNoteEditor<any, any, any>,
  doc: Node,
): void {
  // The document of the editor is then the view with each suggestion
  // reverted.
  clearProposal(editor);
  // The change from that document to the view: the revert of the view, the
  // other way round. Its steps are small (one for each suggestion), as the
  // steps of the library are. One replacement of all changed content would
  // put the two places of a moved block into one step, and the editor
  // gives a new ID to a block that a step adds two times.
  const revert = revertOf(doc);
  editor.exec((state, dispatch) => {
    const tr = state.tr;
    for (let index = revert.steps.length - 1; index >= 0; index--) {
      tr.step(revert.steps[index].invert(revert.docs[index]));
    }
    if (!tr.doc.eq(doc)) {
      throw new Error("The editor does not show the document of the view");
    }
    asDisplay(tr).setMeta("preventAutolink", true);
    // Keep the selection of the user.
    tr.setSelection(state.selection.map(tr.doc, tr.mapping));
    dispatch?.(tr);
    return true;
  });
}

/** The change that reverts each suggestion of a document. */
function revertOf(doc: Node): Transaction {
  const state = EditorState.create({ doc });
  // Without a suggestion, the library can give no transaction: then the
  // change is empty.
  let revert = state.tr;
  revertSuggestions(state, (tr) => {
    revert = tr;
  });
  return revert;
}
