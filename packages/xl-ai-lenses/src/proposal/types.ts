import type { BlockOperation, LensBlock } from "@blocknote/xl-ai/text-lens";

/**
 * One entry of the log of a proposal: one thing that occurred on the
 * document.
 *
 * - `tool-call`: one tool call of an agent that changed the proposal
 *   document, with its ID and its reason.
 * - `reject`: a user rejected one area of the changes, or each open change.
 *   A kept review that the app drops ends with this entry too. The
 *   operations give that part of the proposal document the form of the
 *   document.
 * - `accept`: a user accepted one area, or each open change. The operations
 *   are the change of the document of the app. They do not change the
 *   proposal document.
 *   A reject and an accept have `copies` if the decision made copies of
 *   blocks (see `Copies`).
 * - `review-end`: each change of the agent is decided: no change is open.
 * - `outside-change`: the document of the app changed between two reviews,
 *   without the agent (the user typed, for example). The operations are
 *   that change. No change of the agent was open, thus they change the two
 *   documents of the proposal.
 *
 * Operations have block IDs, and they apply in sequence.
 */
export type Entry =
  | {
      type: "tool-call";
      toolCallId: string;
      /** Why the agent makes the change. A user sees it next to the change. */
      reason: string;
      operations: BlockOperation[];
    }
  | { type: "reject"; operations: BlockOperation[]; copies?: Copies }
  | { type: "accept"; operations: BlockOperation[]; copies?: Copies }
  | { type: "review-end" }
  | { type: "outside-change"; operations: BlockOperation[] };

// REVIEW: a decision to check. A reject and an accept keep their copies in
// the log (`copies`). The marked view uses them when it makes its view from
// the log (`viewFromLog.ts`): it finds the area of the decision with them.
// Before, the copies were only in the memory of the editor.

/**
 * The copies that a decision made. A decision on one place of a moved block
 * keeps the block at its two places, and one of them is then a copy with
 * new IDs. Each key is the ID of a copy, and its value is the ID of the
 * original.
 */
export type Copies = Record<string, string>;

/**
 * The proposal of a document: the changes that agents want, as data next
 * to the document. The document does not change until a user accepts.
 *
 * The proposal is the branch of one document, as a log: the document at
 * the start of the log, and each thing that occurred on the document after
 * it, also after the end of a review. The entries only grow. Two documents
 * come from it (see `createProposalEditor` and `forkPoint`): their
 * difference is the changes of the agents that are open.
 *
 * The proposal has no link to a chat: more than one chat can add tool
 * calls to it, and an agent with no chat. An app stores it with the
 * document, as plain data (JSON).
 */
export type Proposal = {
  /** The document at the start of the log. */
  origin: LensBlock[];
  entries: Entry[];
};

/**
 * The proposal of a document as an app keeps it, with the document, for
 * example in its database: plain data (JSON). A run without an editor
 * makes it from its proposal.
 */
export type KeptProposal = { proposal: Proposal };
