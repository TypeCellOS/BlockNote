import type { ToolResult, ToolTarget } from "../tools/index.js";
import {
  applyStep,
  proposalDocument,
  type ProposalSchema,
} from "./proposal.js";
import type { Batch, Proposal } from "./types.js";

/**
 * A proposal as the target of the tool calls of a run: the change of a tool
 * call goes into the proposal document, not into the document of the app.
 * Each tool call that changes the proposal document gives one batch, with
 * the ID and the reason of the call.
 *
 * The agent works on the proposal document: it sees its own changes, and a
 * later tool call builds on an earlier one.
 *
 * The target does not keep the proposal. `onBatch` gets each batch, and the
 * caller keeps it: a tab in its memory (`withBatch`), a server in a store.
 * A tool call gives its output only after `onBatch` ended, thus the model
 * does not continue on a change that is not kept.
 *
 * `proposal` is the proposal that the run continues: a new one
 * (`createProposal` with the document of the app), or a kept one. `schema`
 * is the schema of the editor of the app.
 */
export function createProposalTarget(options: {
  schema: ProposalSchema;
  proposal: Proposal;
  onBatch: (batch: Batch) => void | Promise<void>;
}): ToolTarget {
  const { schema, onBatch } = options;
  // One headless editor for the run. A replay of the kept proposal gives
  // the same document (see `proposalDocument`).
  const editor = proposalDocument(schema, options.proposal);
  /** The last step. The next step starts after it ended. */
  let last: Promise<unknown> = Promise.resolve();

  async function runStep<Output>(
    previous: Promise<unknown>,
    run: (document: typeof editor) => ToolResult<Output>,
    toolCallId: string,
  ): Promise<Output> {
    // A step that throws must not stop the steps after it.
    await Promise.allSettled([previous]);
    const result = run(editor);
    if (result.change === undefined) {
      return result.output;
    }
    const { operations, reason } = result.change;
    await onBatch({
      source: { type: "tool-call", toolCallId, reason },
      operations: applyStep(editor, operations),
    });
    return result.output(editor);
  }

  return {
    step(run, toolCallId) {
      // The steps run one at a time: a step can wait for `onBatch`.
      const step = runStep(last, run, toolCallId);
      last = step;
      return step;
    },
  };
}
