import type { BlockOperation, LensBlock } from "@blocknote/xl-ai/text-lens";

/**
 * Where a batch comes from.
 *
 * - `tool-call`: one tool call of the agent that changed the proposal
 *   document, with its reason.
 *
 * The type is a union with one member. A decision of a user on one tool
 * call is a write to the proposal too, and it will be a second source.
 */
export type BatchSource = {
  type: "tool-call";
  toolCallId: string;
  /** Why the agent makes the change. A user sees it next to the change. */
  reason: string;
};

/**
 * One step of a proposal: the operations that change the proposal document
 * before the step into the proposal document after it.
 */
export type Batch = {
  source: BatchSource;
  /** The operations, with block IDs. They apply in sequence. */
  operations: BlockOperation[];
};

/**
 * The proposal of an agent: the changes that the agent wants, as data next
 * to the document. The document does not change until a user accepts.
 *
 * The proposal document is `origin` with the operations of each batch, in
 * sequence. The batches only grow. The proposal is plain data (JSON): a tab
 * can keep it, and a server can store it.
 */
export type Proposal = {
  /** The document when the proposal started. */
  origin: LensBlock[];
  batches: Batch[];
};
