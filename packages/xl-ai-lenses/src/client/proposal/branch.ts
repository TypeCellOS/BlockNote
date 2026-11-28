import type { BlockNoteEditor } from "@blocknote/core";
import type { BlockOperation } from "@blocknote/xl-ai/text-lens";

import {
  applyToDocument,
  createProposal,
  createProposalTarget,
  type Proposal,
  proposalChanges,
  withBatch,
} from "../../proposal/index.js";
import {
  checkCanShowProposal,
  clearProposal,
  mainDocumentOf,
  showProposal,
} from "./display.js";
import type { BranchDefinition } from "../branch.js";
import { createDocumentAgentExtension } from "../documentAgentExtension.js";
import { DocumentAgentSuggestionMarks } from "./suggestionMarks.js";

/**
 * The proposal as a branch: the tool calls write to a proposal (an origin
 * and a batch for each tool call), and the editor shows the changes of the
 * proposal as suggestions (see `showProposal`). The editor is read-only
 * during the review: the suggestions are in the document of the editor.
 *
 * In the first version, no other writer changes the document during a
 * review. Thus the document of the editor is the origin of the proposal.
 */
function proposalBranch(
  editor: BlockNoteEditor<any, any, any>,
): BranchDefinition {
  let open: Proposal | undefined;
  /** The changes that the display shows now. */
  let shown: BlockOperation[] = [];

  function proposal(): Proposal {
    if (open === undefined) {
      throw new Error("The proposal branch has no open review");
    }
    return open;
  }

  return {
    readOnly: true,
    extensions: [DocumentAgentSuggestionMarks()],
    startReview() {
      // Before the run: an editor that cannot show the changes must refuse
      // the request, not fail after the first change.
      checkCanShowProposal(editor);
      open = createProposal(editor.document);
      return createProposalTarget({
        schema: editor.schema,
        proposal: open,
        onBatch(batch) {
          open = withBatch(proposal(), batch);
        },
      });
    },
    hasChanges() {
      return shown.length > 0;
    },
    show() {
      // The changes are computed on the document without the display.
      clearProposal(editor);
      shown = proposalChanges(editor, proposal());
      showProposal(editor, shown);
    },
    acceptAll() {
      clearProposal(editor);
      // One transaction of the document: one undo reverts the accept.
      applyToDocument(editor, proposalChanges(editor, proposal()));
    },
    rejectAll() {
      clearProposal(editor);
    },
    endReview() {
      // The display is empty here: a decision cleared it, or the run showed
      // no change.
      open = undefined;
      shown = [];
    },
    mainDocument() {
      return mainDocumentOf(editor);
    },
  };
}

/**
 * The document agent extension with the proposal: the changes of the agent
 * show as suggestions in the editor, and the user accepts or rejects them.
 * It adds the suggestion marks to the editor (`DocumentAgentSuggestionMarks`).
 */
export const DocumentAgentExtension =
  createDocumentAgentExtension(proposalBranch);
