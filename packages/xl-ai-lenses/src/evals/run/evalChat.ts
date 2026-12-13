import { Chat } from "@ai-sdk/react";
import type { BlockNoteEditor, PartialBlock } from "@blocknote/core";
import {
  type ChatTransport,
  lastAssistantMessageIsCompleteWithToolCalls,
  type ToolSet,
} from "ai";

import {
  type AgentRequest,
  DocumentAgentExtension,
} from "../../client/index.js";
import type { AgentMessage } from "../../testUtilChat.js";
import type { ToolkitImplementation } from "../../tools/index.js";
import { type ModelCall, modelCallsOf } from "./modelCalls.js";

// The chat of the evals: the chat of an app, with a measurement of each
// request of the user. An eval runs the agent with the same parts as an app
// (see `chat.ts` and `editor.ts` of the example
// `10-document-agent-ai-elements`), so that it measures what
// a user gets: the document agent extension of the package in the editor
// of the case, in the review mode, and a chat whose tool calls the
// extension runs (`runToolCall`).

/**
 * The options of the editor of a case, for the `setupEditor` fixture of
 * the tests: the document of the case, and the document agent extension
 * with the part of the toolkit that the editor runs, in the review mode
 * (an app gives no more options).
 */
export function evalEditorOptions(
  document: PartialBlock<any, any, any>[],
  toolkit: ToolkitImplementation<ToolSet>,
) {
  return {
    mountType: false as const,
    // The cases are for the default schema of BlockNote.
    initialContent: document as PartialBlock[],
    // The expected documents have no empty block at the end.
    trailingBlock: false,
    extensions: [DocumentAgentExtension({ toolkit })],
  };
}

/**
 * The document agent extension of the editor of a case (see
 * `evalEditorOptions`).
 */
export function documentAgentOf(editor: BlockNoteEditor<any, any, any>) {
  const agent = editor.getExtension(DocumentAgentExtension);
  if (agent === undefined) {
    throw new Error(
      "The editor of the case has no document agent extension (see `evalEditorOptions`)",
    );
  }
  return agent;
}

/**
 * One request of the user that ran, with its measurements.
 */
export type MeasuredRequest = {
  /**
   * The messages that the request added to the chat: the prompt, and the
   * message of the agent. The prompt has the read of the editor, if the
   * agent did not have the document.
   */
  messages: AgentMessage[];
  /** From the prompt to the end of the request. */
  durationMs: number;
  /**
   * From the prompt to the first change that the user sees: the first
   * change of the review. `undefined` if the request changed nothing.
   */
  firstChangeMs: number | undefined;
  /** The model calls of the request that the model answered, in order. */
  modelCalls: ModelCall[];
  /**
   * The time in the tools, in the editor: each tool call of the agent. With
   * the times of the model calls, it shows where the time of a request
   * goes.
   */
  toolMs: number;
} & RequestEnd;

/**
 * Makes the chat of an app for the document agent extension of the editor
 * (see `evalEditorOptions`). `transport` is the connection to the agent:
 * its stream must have the measurements of the model calls (the option
 * `messageMetadata: modelCallMetadata`).
 */
export function createEvalChat(
  editor: BlockNoteEditor<any, any, any>,
  transport: ChatTransport<AgentMessage>,
) {
  const agent = documentAgentOf(editor);
  let toolMs = 0;
  const chat: Chat<AgentMessage> = new Chat<AgentMessage>({
    transport,
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,
    // The extension runs each tool call, with a clock around it.
    onToolCall: async ({ toolCall }) => {
      const startedAt = performance.now();
      try {
        await agent.runToolCall(chat, toolCall);
      } finally {
        toolMs += performance.now() - startedAt;
      }
    },
  });

  /**
   * Sends one request of the user as an app does it (`send` of the
   * extension), and measures it.
   *
   * The chat has no limit for the number of model calls of a request:
   * `signal` is the limit.
   */
  async function send(
    request: AgentRequest,
    signal: AbortSignal,
  ): Promise<MeasuredRequest> {
    const startedAt = performance.now();
    const since = () => Math.round(performance.now() - startedAt);
    const messagesBefore = chat.messages.length;
    toolMs = 0;
    let firstChangeMs: number | undefined;
    // The display of the review does not fire `onChange` of the editor
    // (an app must not save it): its state tells the change.
    const stopWatch = agent.store.subscribe(() => {
      firstChangeMs ??= since();
    });
    const stop = () => void chat.stop();
    signal.addEventListener("abort", stop);
    try {
      // `stop` stops only a request that the chat started.
      if (!signal.aborted) {
        // This ends after the last model call of the request: the chat
        // sends the next request itself when each tool call has its output.
        await agent.send(chat, request);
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
