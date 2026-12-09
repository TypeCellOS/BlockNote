import type { BlockNoteEditor } from "@blocknote/core";

import type { ToolResult, ToolTarget } from "../tools/index.js";
import { applyToolCall } from "./proposal.js";
import type { Entry } from "./types.js";

/**
 * A proposal document as the target of the tool calls of a run: the change
 * of a tool call goes into the proposal document, not into the document of
 * the app. Each tool call that changes the proposal document gives one
 * entry, with the ID and the reason of the call.
 *
 * The agent works on the proposal document: it sees its own changes, and a
 * later tool call builds on an earlier one.
 *
 * `editor` has the proposal document of the proposal that the run
 * continues (see `createProposalEditor`): of a new proposal, or of a kept one.
 * The caller keeps it. It is the working copy of the proposal: the caller
 * can read it after each tool call, without a replay of the proposal.
 *
 * The target does not keep the proposal. `onEntry` gets each entry, and the
 * caller keeps it: a tab in its memory (`withEntry`), a server in a store.
 * A tool call gives its output only after `onEntry` ended, thus the model
 * does not continue on a change that is not kept.
 */
export function createProposalTarget(options: {
  editor: BlockNoteEditor<any, any, any>;
  onEntry: (entry: Entry) => void | Promise<void>;
}): ToolTarget {
  const { editor, onEntry } = options;
  /** The last step. The next step starts after it ended. */
  let last: Promise<unknown> = Promise.resolve();

  async function runStep<Output>(
    previous: Promise<unknown>,
    run: (editor: BlockNoteEditor<any, any, any>) => ToolResult<Output>,
    toolCallId: string,
  ): Promise<Output> {
    // A throw of a step is a fault (for example of the store of the app):
    // each later step then throws the same error.
    await previous;
    const result = run(editor);
    if (result.change === undefined) {
      return result.output;
    }
    const { operations, reason } = result.change;
    const applied = applyToolCall(editor, operations);
    // The output before the wait: a decision of the user during the save
    // changes the document, and the output tells the agent only its own
    // change (for example the hash of the document after it).
    const output = result.output(editor);
    await onEntry({
      type: "tool-call",
      toolCallId,
      reason,
      operations: applied,
    });
    return output;
  }

  return {
    step(run, toolCallId) {
      // The steps run one at a time: a step can wait for `onEntry`.
      const step = runStep(last, run, toolCallId);
      last = step;
      return step;
    },
  };
}
