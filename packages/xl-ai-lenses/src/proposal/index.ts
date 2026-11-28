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
export {
  applyStep,
  applyToDocument,
  createProposal,
  proposalDocument,
  type ProposalSchema,
  withBatch,
} from "./proposal.js";
export { proposalChanges } from "./changes.js";
export { createProposalTarget } from "./target.js";
export type { Batch, BatchSource, Proposal } from "./types.js";
