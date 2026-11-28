import type { BlockNoteEditor } from "@blocknote/core";
import type { ChatTransport } from "ai";

import { markdownToolDefinitions } from "../../definitions/index.js";
import type { AgentMessage } from "../../testUtilChat.js";
import type { ToolImplementations } from "../../tools/index.js";
import { isCallOfEditor } from "../../tools/readDocumentForAgent.js";
import { toolCallLog } from "../../tools/toolCallLog.js";
import type { CheckResult, Scenario } from "../scenario/scenario.js";
import { createEvalChat, type MeasuredRequest } from "./evalChat.js";

// Runs one case: sends its requests to the agent in one chat, gives the
// check of the case the documents and what the agent did, and returns the
// result with the measurements of each request.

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
 * Runs the case on the editor, which has the document of the case.
 * `transport` is the connection to the agent, and `tools` are the
 * implementations of the tools of the toolkit (see `createEvalChat`).
 * `signal` stops the run.
 */
export async function runScenario(
  scenario: Scenario,
  editor: BlockNoteEditor<any, any, any>,
  transport: ChatTransport<AgentMessage>,
  tools: ToolImplementations<typeof markdownToolDefinitions>,
  signal: AbortSignal,
): Promise<ScenarioRun> {
  const evalChat = createEvalChat(editor, transport, tools);
  const before = editor.document;
  const asked: NonNullable<Scenario["followUps"]> = [
    { prompt: scenario.prompt },
    ...(scenario.followUps ?? []),
  ];
  const requests: RequestRun[] = [];
  for (const { prompt, otherWriter } of asked) {
    // A change of a second writer is not a change of the request.
    otherWriter?.(editor);
    const documentBefore = JSON.stringify(editor.document);
    const request = await evalChat.send(prompt, signal);
    requests.push({
      ...request,
      answer: answerOf(request.messages),
      changed: JSON.stringify(editor.document) !== documentBefore,
      toolCalls: toolCallsOf(request.messages),
    });
    if (request.outcome !== "completed") {
      break;
    }
  }
  const check = scenario.check({ before, after: editor.document, requests });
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

/** The tool calls of the agent in the messages of a request. */
function toolCallsOf(messages: AgentMessage[]): ToolCallSummary[] {
  // The agent did not make the read that the editor made for it.
  const ofAgent = messages.map((message) => ({
    ...message,
    parts: message.parts.filter((part) => !isCallOfEditor(part)),
  }));
  return toolCallLog<typeof markdownToolDefinitions>(
    ofAgent,
    markdownToolDefinitions,
  ).map(({ toolName, output }) => ({
    toolName,
    error: "error" in output ? output.error : undefined,
  }));
}
