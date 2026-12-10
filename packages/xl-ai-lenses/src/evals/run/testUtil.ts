import { BlockNoteEditor } from "@blocknote/core";
import type { Agent, ToolSet } from "ai";

import { markdownToolkitImplementation } from "../../markdown/index.js";
import { operationsTo } from "../../proposal/index.js";
import { agentTransport } from "../../testUtilChat.js";
import type { ToolTarget } from "../../tools/index.js";
import type {
  CheckResult,
  RequestSummary,
  Scenario,
} from "../scenario/scenario.js";
import type { Step } from "../scenario/testUtil.js";
import { documentAgentOf, evalEditorOptions } from "./evalChat.js";
import { createEvalReview } from "./evalReview.js";
import { modelCallMetadata } from "./modelCalls.js";

// For the tests of a run of the evals, with the mock model in the place of
// a real model (see `testUtilChat.ts`).

/**
 * The transport of an eval, without a network: the agent, with the
 * measurements of its model calls in its stream. The backend of the evals
 * gives the same stream (`backend.ts`).
 */
export function measuredTransport<Tools extends ToolSet>(
  agent: Agent<never, Tools>,
) {
  return agentTransport(agent, { messageMetadata: modelCallMetadata });
}

/** The signal of a caller that does not stop the request. */
export const noStop = new AbortController().signal;

/**
 * The result of the check of a case for what an agent does and answers in
 * each request, with the decisions and the changes of the user of the case
 * as a run makes them (see `runScenario`). The test of a suite uses it to
 * prove the decisions of its cases without a model. The change of the
 * agent in a request is one tool call on the target of the document agent
 * extension.
 */
export async function checkWithReview(
  scenario: Scenario,
  agent: readonly Pick<Step, "agent" | "answer">[],
): Promise<CheckResult> {
  const editor = BlockNoteEditor.create(
    evalEditorOptions(scenario.document, markdownToolkitImplementation),
  );
  const { target } = documentAgentOf(editor);
  const review = createEvalReview(editor);
  const before = editor.document;
  const asked = [{}, ...(scenario.followUps ?? [])];
  const requests: RequestSummary[] = [];
  for (const [index, followUp] of asked.entries()) {
    review.beforeRequest(followUp);
    const documentBefore = JSON.stringify(await review.document());
    const change = agent[index]?.agent;
    if (change !== undefined) {
      await toolCall(target, change, `call-${index}`);
    }
    const document = await review.document();
    requests.push({
      answer: agent[index]?.answer ?? "Done.",
      changed: JSON.stringify(document) !== documentBefore,
      document,
    });
  }
  return scenario.check({ before, after: await review.document(), requests });
}

/**
 * Makes the change of `edit` as one tool call on the target: `edit`
 * changes a copy of the document that the tool call reads.
 */
export async function toolCall(
  target: ToolTarget,
  edit: NonNullable<Step["agent"]>,
  toolCallId: string,
): Promise<void> {
  await target.step((document) => {
    const copy = BlockNoteEditor.create({
      schema: document.schema,
      initialContent: document.document,
      trailingBlock: false,
    });
    edit(copy);
    const operations = operationsTo(document, copy.document);
    if (operations.length === 0) {
      return { output: undefined };
    }
    return { change: { operations, reason: "" }, output: () => undefined };
  }, toolCallId);
}
