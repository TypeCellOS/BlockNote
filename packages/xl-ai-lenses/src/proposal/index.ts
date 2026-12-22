/**
 * The proposal: the changes of an agent as data next to the document, the
 * document that the changes give, and the target of the tool calls of a run
 * on a proposal. This folder has no code for the view of an editor: a tab
 * and a server can use it. The proposal in an editor is in `client/proposal`.
 *
 * The API of this folder for the other folders: they import only this
 * file. The other files export more only for the files of this folder and
 * for their unit tests.
 */
export { operationsTo, proposalChanges } from "./changes.js";
export { hasOpenChanges } from "./log.js";
export {
  applyStep,
  createProposal,
  createProposalEditor,
  documentsOfOpenReview,
  forkPoint,
  isChangeEntry,
  lensOperations, withEntry, type ChangeEntry, type ProposalSchema
} from "./proposal.js";
export { blockIdsOf, reasonsOf } from "./reasons.js";
export { createProposalTarget } from "./target.js";
export type { Copies, Entry, KeptProposal, Proposal } from "./types.js";

// // TODO YED: review files in this proposal dir