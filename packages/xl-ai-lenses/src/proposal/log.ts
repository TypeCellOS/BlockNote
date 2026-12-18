import type { Entry, Proposal } from "./types.js";

// What the log of a proposal says without a replay. This file has no code
// of BlockNote (it imports only types): a store, or a server without an
// editor, can use it on the kept data. It is also in the entry point
// `./server`.

/**
 * True if the proposal has changes of the agent that the user did not
 * decide on: a tool call after the last end of a review. An app uses it to
 * know if a kept proposal has a review to continue (the document agent
 * extension continues it when the editor has its document), and a server
 * to find the documents with open changes.
 */
export function hasOpenChanges(proposal: Proposal): boolean {
  return openEntries(proposal).some((entry) => entry.type === "tool-call");
}

/**
 * The entries of the review that is open, or of the next review if none is
 * open: the entries after the last end of a review.
 *
 * @internal
 */
export function openEntries(proposal: Proposal): Entry[] {
  const end = proposal.entries.findLastIndex(
    (entry) => entry.type === "review-end",
  );
  return proposal.entries.slice(end + 1);
}
