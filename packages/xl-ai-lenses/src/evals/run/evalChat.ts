import type { BlockNoteEditor } from "@blocknote/core";
import type { ChatTransport } from "ai";

import type { markdownToolDefinitions } from "../../definitions/index.js";
import { type AgentMessage, appChat } from "../../testUtilChat.js";
import {
  createBaseTarget,
  sendMessageWithDocument,
  type ToolImplementations,
  type ToolTarget,
} from "../../tools/index.js";
import { type ModelCall, modelCallsOf } from "./modelCalls.js";

// The chat of the evals: the chat of an app, with a measurement of each
// request of the user. An eval runs the agent with the same parts as an app
// (see `App.tsx` of the example "document agent"), so that it measures what
// a user gets.

/**
 * One request of the user that ran, with its measurements.
 */
export type MeasuredRequest = {
  /**
   * The messages that the request added to the chat: the prompt, and the
   * message of the agent. That message starts with the read of the editor,
   * if the agent did not have the document.
   */
  messages: AgentMessage[];
  /** From the prompt to the end of the request. */
  durationMs: number;
  /** From the prompt to the first change of the document. `undefined` if the request changed nothing. */
  firstChangeMs: number | undefined;
  /** The model calls of the request that the model answered, in order. */
  modelCalls: ModelCall[];
  /**
   * The time in the tools, in the editor: each tool call of the agent, and
   * the read that the editor makes for the agent. With the times of the
   * model calls, it shows where the time of a request goes.
   */
  toolMs: number;
} & RequestEnd;

/**
 * Makes the chat of an app on the document of the editor. `transport` is
 * the connection to the agent: its stream must have the measurements of
 * the model calls (the option `messageMetadata: modelCallMetadata`).
 * `tools` are the implementations of the tools of the toolkit.
 */
export function createEvalChat(
  editor: BlockNoteEditor<any, any, any>,
  transport: ChatTransport<AgentMessage>,
  tools: ToolImplementations<typeof markdownToolDefinitions>,
) {
  // The target of the tool calls, with a clock around each step.
  const base = createBaseTarget(editor);
  let toolMs = 0;
  const target: ToolTarget = {
    async step(run, toolCallId) {
      const startedAt = performance.now();
      try {
        return await base.step(run, toolCallId);
      } finally {
        toolMs += performance.now() - startedAt;
      }
    },
  };
  const chat = appChat(target, transport, { tools });

  /**
   * Sends one request of the user as an app does it, and measures it.
   *
   * The chat has no limit for the number of model calls of a request:
   * `signal` is the limit.
   */
  async function send(
    prompt: string,
    signal: AbortSignal,
  ): Promise<MeasuredRequest> {
    const startedAt = performance.now();
    const since = () => Math.round(performance.now() - startedAt);
    const messagesBefore = chat.messages.length;
    toolMs = 0;
    let firstChangeMs: number | undefined;
    const stopWatch = editor.onChange(() => {
      firstChangeMs ??= since();
    });
    const stop = () => void chat.stop();
    signal.addEventListener("abort", stop);
    try {
      // `stop` stops only a request that the chat started.
      if (!signal.aborted) {
        // This ends after the last model call of the request: the chat
        // sends the next request itself when each tool call has its output.
        await sendMessageWithDocument(chat, target, { text: prompt });
      }
    } finally {
      signal.removeEventListener("abort", stop);
      stopWatch();
    }
    const durationMs = since();
    const messages = chat.messages.slice(messagesBefore);
    const modelCalls = modelCallsOf(messages);
    const end = requestEnd(chat.error, signal, modelCalls);
    if (end.outcome === "completed" && modelCalls.length === 0) {
      throw new Error(
        "The request has no measurement of a model call. The stream of the transport needs the option `messageMetadata: modelCallMetadata`.",
      );
    }
    return {
      messages,
      durationMs,
      firstChangeMs,
      modelCalls,
      toolMs: Math.round(toolMs),
      ...end,
    };
  }

  return { send };
}

/**
 * How a request ended. `completed`: the agent gave its last answer.
 * `failed`: a model call failed, or a tool threw. `aborted`: the signal of
 * the caller stopped the request. `truncated`: the limit of the output
 * tokens cut off an answer of the model.
 *
 * Only a request that completed says something about the agent. Each
 * other end is a fault of the run.
 */
type RequestEnd =
  | { outcome: "completed" }
  | { outcome: "failed"; error: Error }
  | { outcome: "aborted" }
  | { outcome: "truncated" };

function requestEnd(
  error: Error | undefined,
  signal: AbortSignal,
  modelCalls: readonly ModelCall[],
): RequestEnd {
  if (signal.aborted) {
    return { outcome: "aborted" };
  }
  // The chat keeps the error of a request that failed: it does not throw.
  if (error !== undefined) {
    return { outcome: "failed", error };
  }
  if (modelCalls.some((call) => call.finishReason === "length")) {
    return { outcome: "truncated" };
  }
  return { outcome: "completed" };
}
