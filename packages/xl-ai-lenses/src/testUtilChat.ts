import { Chat } from "@ai-sdk/react";
import type { BlockNoteEditor } from "@blocknote/core";
import {
  type ChatTransport,
  DirectChatTransport,
  type InferAgentUIMessage,
  lastAssistantMessageIsCompleteWithToolCalls,
  ToolLoopAgent,
} from "ai";
import {
  convertArrayToReadableStream,
  mockId,
  MockLanguageModelV4,
} from "ai/test";

import { markdownToolkit } from "./toolkit/index.js";
import { markdownToolDefinitions } from "./definitions/index.js";
import { createBaseTarget } from "./tools/baseTarget.js";
import { markdownTools } from "./tools/markdownTools.js";
import { runChatToolCall } from "./tools/runChatToolCall.js";
import type { ToolImplementations, ToolTarget } from "./tools/tool.js";
import { toolCallLog } from "./tools/toolCallLog.js";

// The parts of an app for the tests of a run in a chat: a `Chat` object of
// the AI SDK, whose tool calls run in the editor ("client-side tools"), and
// an agent of the AI SDK that makes one model call for each request.
//
// The model is the mock model of the AI SDK (`ai/test`): it gives one answer
// of a list for each model call, and it records each call.

/**
 * The agent of an app: a model, with the tools and the instructions of the
 * markdown toolkit. The tools have no `execute`, thus a model call of the
 * agent ends at its tool calls.
 */
export function markdownAgent(model: MockLanguageModelV4) {
  return new ToolLoopAgent({ model, ...markdownToolkit });
}

/** A chat message whose tool calls have the types of the tools of the agent. */
export type AgentMessage = InferAgentUIMessage<
  ReturnType<typeof markdownAgent>
>;

export type ModelCall = MockLanguageModelV4["doStreamCalls"][number];
type ModelAnswer = Awaited<ReturnType<MockLanguageModelV4["doStream"]>>;
type StreamPart =
  ModelAnswer["stream"] extends ReadableStream<infer Part> ? Part : never;

/** One answer of the mock model: the parts, and the end of the answer. */
function answer(
  parts: StreamPart[],
  end: "stop" | "tool-calls" | "length",
): ModelAnswer {
  return {
    stream: convertArrayToReadableStream<StreamPart>([
      ...parts,
      {
        type: "finish",
        finishReason: { unified: end, raw: undefined },
        usage: {
          inputTokens: {
            total: 10,
            noCache: 10,
            cacheRead: undefined,
            cacheWrite: undefined,
          },
          outputTokens: { total: 5, text: 5, reasoning: undefined },
        },
      },
    ]),
  };
}

/** An answer of the mock model that is a text. */
export function textAnswer(text: string): ModelAnswer {
  return answer(textParts(text), "stop");
}

/**
 * An answer that the provider ends with an error in the middle of its
 * stream, after the start of a text. The stream has no end with token
 * counts.
 */
export function brokenAnswer(message: string): ModelAnswer {
  return {
    stream: convertArrayToReadableStream<StreamPart>([
      { type: "text-start", id: "text-1" },
      { type: "text-delta", id: "text-1", delta: "The new" },
      { type: "error", error: { message } },
    ]),
  };
}

/** A text answer that the limit of the output tokens cut off. */
export function cutOffAnswer(text: string): ModelAnswer {
  return answer(textParts(text), "length");
}

function textParts(text: string): StreamPart[] {
  return [
    { type: "text-start", id: "text-1" },
    { type: "text-delta", id: "text-1", delta: text },
    { type: "text-end", id: "text-1" },
  ];
}

const toolCallId = mockId({ prefix: "call" });

/** An answer of the mock model that is one or more tool calls. */
export function toolCallsAnswer(
  ...calls: { toolName: string; input: unknown }[]
): ModelAnswer {
  return answer(
    calls.map(({ toolName, input }) => ({
      type: "tool-call",
      toolCallId: toolCallId(),
      toolName,
      input: JSON.stringify(input),
    })),
    "tool-calls",
  );
}

/** An answer of the mock model that is one edit: it changes the title `old` to `title`. */
export function titleEdit(old: string, title: string): ModelAnswer {
  return toolCallsAnswer({
    toolName: "editText",
    input: { old, new: title, reason: "" },
  });
}

/**
 * The transport of the tests. It is in the place of the chat route of an
 * app. A route gives the same agent the messages of a request
 * (`createAgentUIStreamResponse`), and this transport makes the same steps
 * without a network. The agent is in the tab only because a test has no
 * server. Its tools have no `execute`, thus the agent cannot run a tool
 * call: the chat runs it, as with a route.
 */
export function transportOf(model: MockLanguageModelV4) {
  return new DirectChatTransport({ agent: markdownAgent(model) });
}

/**
 * The chat of an app: a `Chat` object whose tool calls run on the target,
 * and that sends the next request when each tool call has its output.
 * `transport` is the connection to the agent, and `tools` are the
 * implementations of the tools. `messages` are the saved messages of a
 * chat, as after a reload.
 */
export function appChat(
  target: ToolTarget,
  transport: ChatTransport<AgentMessage>,
  {
    tools,
    messages,
  }: {
    tools: ToolImplementations<typeof markdownToolDefinitions>;
    messages?: AgentMessage[];
  },
) {
  const chat: Chat<AgentMessage> = new Chat<AgentMessage>({
    messages,
    transport,
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,
    onToolCall: async ({ toolCall }) => {
      await runChatToolCall(chat, toolCall, { tools, target });
    },
  });
  return chat;
}

/**
 * The chat of an app whose agent has the mock model, and whose tool calls
 * run on the document of the editor.
 */
export function markdownAgentChat(
  editor: BlockNoteEditor<any, any, any>,
  model: MockLanguageModelV4,
  messages?: AgentMessage[],
) {
  return appChat(createBaseTarget(editor), transportOf(model), {
    tools: markdownTools,
    messages,
  });
}

/** For each tool call of the chat that has an output: true if it applied or read, false if it failed. */
export function resultsOf(messages: AgentMessage[]): boolean[] {
  return toolCallLog<typeof markdownToolDefinitions>(
    messages,
    markdownToolDefinitions,
  ).map((call) => !("error" in call.output));
}

/** A model that reads, then makes two edits in one answer, then answers. The second edit needs the first. */
export function modelWithTwoEditsInOneAnswer() {
  return new MockLanguageModelV4({
    doStream: [
      toolCallsAnswer({ toolName: "readDocument", input: {} }),
      toolCallsAnswer(
        {
          toolName: "editText",
          input: { old: "First paragraph.", new: "One.", reason: "" },
        },
        // This call applies only to the document after the call before it,
        // and only if the agent has that text.
        {
          toolName: "editText",
          input: { old: "One.", new: "Uno.", reason: "" },
        },
      ),
      textAnswer("Done."),
    ],
  });
}

/** The text of each tool result that the model got in one model call. */
export function toolResultTexts(call: ModelCall): string[] {
  return call.prompt.flatMap((message) =>
    message.role === "tool"
      ? message.content.flatMap((part) =>
          part.type === "tool-result" && part.output.type === "text"
            ? [part.output.value]
            : [],
        )
      : [],
  );
}
