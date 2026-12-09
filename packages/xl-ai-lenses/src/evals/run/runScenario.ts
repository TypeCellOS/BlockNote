import type { Block, BlockNoteEditor } from "@blocknote/core";
import { type ChatTransport, getStaticToolName } from "ai";

import { markdownToolDefinitions } from "../../definitions/index.js";
import { type AgentMessage, toolCallsWithOutput } from "../../testUtilChat.js";
import type { ToolImplementations } from "../../tools/index.js";
import type { CheckResult, Scenario } from "../scenario/scenario.js";
import { createEvalChat, type MeasuredRequest } from "./evalChat.js";
import { createEvalReview } from "./evalReview.js";

// Runs one case: sends its requests to the agent in one chat, makes the
// decisions of the user between them, gives the check of the case the
// documents and what the agent did, and returns the result with the
// measurements of each request.

/** One tool call of the agent that ended. */
export type ToolCallSummary = {
  toolName: string;
  /**
   * The expected failure of the call, for example `not-found`. `undefined`
   * if the call applied or read.
   */
  error: string | undefined;
};

/** One request of a case that ran: its measurements, and what the agent did. */
export type RequestRun = MeasuredRequest & {
  /** The last text of the agent ("" if it gave none). */
  answer: string;
  /** True if the request changed the document. */
  changed: boolean;
  /** The tool calls of the agent that ended, in order. */
  toolCalls: ToolCallSummary[];
};

export type ScenarioRun = {
  /** True if each request completed and the check passed. */
  pass: boolean;
  check: CheckResult;
  /**
   * One entry for each request that ran: the prompt, then each follow-up.
   * A request that did not complete is the last entry.
   */
  requests: RequestRun[];
};

/**
 * Runs the case on the editor, which has the document of the case and the
 * document agent extension (see `evalEditorOptions`). `transport` is the
 * connection to the agent, and `tools` are the implementations of the
 * tools of the toolkit (see `createEvalChat`). `signal` stops the run.
 */
export async function runScenario(
  scenario: Scenario,
  editor: BlockNoteEditor<any, any, any>,
  transport: ChatTransport<AgentMessage>,
  tools: ToolImplementations<typeof markdownToolDefinitions>,
  signal: AbortSignal,
): Promise<ScenarioRun> {
  const evalChat = createEvalChat(editor, transport, tools);
  const review = createEvalReview(editor);
  const before = editor.document;
  const asked: NonNullable<Scenario["followUps"]> = [
    { prompt: scenario.prompt },
    ...(scenario.followUps ?? []),
  ];
  const requests: RequestRun[] = [];
  /** The document after each request that ran. */
  const documents: Block<any, any, any>[][] = [];
  for (const followUp of asked) {
    // A decision of the user and a change of a second writer are not
    // changes of the request.
    review.beforeRequest(followUp);
    const documentBefore = JSON.stringify(await review.document());
    const request = await evalChat.send(followUp.prompt, signal);
    const document = await review.document();
    requests.push({
      ...request,
      answer: answerOf(request.messages),
      changed: JSON.stringify(document) !== documentBefore,
      toolCalls: toolCallsOf(request.messages),
    });
    documents.push(document);
    if (request.outcome !== "completed") {
      break;
    }
  }
  const check = scenario.check({
    before,
    after: await review.document(),
    requests: requests.map(({ answer, changed }, index) => ({
      answer,
      changed,
      document: documents[index],
    })),
  });
  const completed = requests.every(({ outcome }) => outcome === "completed");
  return { pass: completed && check.pass, check, requests };
}

/** The last text of the agent in the messages of a request. */
function answerOf(messages: AgentMessage[]): string {
  const texts = messages
    .filter((message) => message.role === "assistant")
    .flatMap((message) => message.parts)
    .flatMap((part) => (part.type === "text" ? [part.text] : []));
  return texts.at(-1) ?? "";
}

/**
 * The tool calls of the agent in the messages of a request. The read of the
 * editor is a data part of the message of the user, not a tool call.
 */
function toolCallsOf(messages: AgentMessage[]): ToolCallSummary[] {
  return toolCallsWithOutput(messages).map((part) => ({
    toolName: getStaticToolName(part),
    error: "error" in part.output ? part.output.error : undefined,
  }));
}
