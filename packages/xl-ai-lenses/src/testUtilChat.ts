import { Chat } from "@ai-sdk/react";
import type { BlockNoteEditor } from "@blocknote/core";
import {
  type Agent,
  type ChatTransport,
  convertToModelMessages,
  type InferUITools,
  isStaticToolUIPart,
  lastAssistantMessageIsCompleteWithToolCalls,
  safeValidateUIMessages,
  ToolLoopAgent,
  type ToolSet,
  type ToolUIPart,
  toUIMessageStream,
  type UIMessage,
  type UIMessageStreamOptions,
} from "ai";
import {
  convertArrayToReadableStream,
  mockId,
  MockLanguageModelV4,
} from "ai/test";

import {
  documentAgentDataSchemas,
  type DocumentAgentDataTypes,
} from "./definitions/index.js";
import {
  markdownToolDefinitions,
  markdownToolkitDefinition,
} from "./markdown/definitions/index.js";
import { markdownToolImplementations } from "./markdown/index.js";
import { createBaseTarget } from "./testUtil.js";
import {
  runChatToolCall,
  type ToolImplementations,
  type ToolTarget,
} from "./tools/index.js";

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
  return new ToolLoopAgent({
    model,
    tools: markdownToolkitDefinition.tools,
    instructions: markdownToolkitDefinition.instructions,
  });
}

/**
 * A chat message whose tool calls have the types of the tools of the agent,
 * and whose data parts have the types of the data parts of a request.
 */
export type AgentMessage = UIMessage<
  unknown,
  DocumentAgentDataTypes,
  InferUITools<typeof markdownToolDefinitions>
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

/**
 * An answer whose tool call the model does not finish: the stream gives the
 * start of the input of the call, and then nothing, until a stop.
 */
export function unfinishedToolCallAnswer(toolName: string): ModelAnswer {
  return {
    stream: new ReadableStream<StreamPart>({
      start(controller) {
        controller.enqueue({ type: "stream-start", warnings: [] });
        controller.enqueue({
          type: "tool-input-start",
          id: "unfinished",
          toolName,
        });
        controller.enqueue({
          type: "tool-input-delta",
          id: "unfinished",
          delta: '{"old":"Ti',
        });
      },
    }),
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

/** An answer that the provider ends with an error before its first part. */
export function failedAnswer(message: string): ModelAnswer {
  return {
    stream: convertArrayToReadableStream<StreamPart>([
      { type: "error", error: { message } },
    ]),
  };
}

/**
 * An answer that the provider ends with an error while the model writes the
 * input of a tool call.
 */
export function brokenToolCallAnswer(
  toolName: string,
  message: string,
): ModelAnswer {
  return {
    stream: convertArrayToReadableStream<StreamPart>([
      { type: "stream-start", warnings: [] },
      { type: "tool-input-start", id: "unfinished", toolName },
      { type: "tool-input-delta", id: "unfinished", delta: '{"old":"Ti' },
      { type: "error", error: { message } },
    ]),
  };
}

/**
 * A model whose stream gives the parts that the test gives with `output`,
 * at the time of the call of `output`. The stream does not end until the
 * chat stops the run. For a run with one model call.
 */
export function modelWithOpenStream(): {
  doStream: MockLanguageModelV4["doStream"];
  output: (...parts: StreamPart[]) => void;
} {
  let controller: ReadableStreamDefaultController<StreamPart> | undefined;
  const doStream: MockLanguageModelV4["doStream"] = async ({
    abortSignal,
  }) => ({
    stream: new ReadableStream<StreamPart>({
      start(streamController) {
        controller = streamController;
        abortSignal?.addEventListener("abort", () =>
          streamController.error(abortSignal.reason),
        );
      },
    }),
  });
  function output(...parts: StreamPart[]) {
    if (controller === undefined) {
      throw new Error("The model has no call yet");
    }
    for (const part of parts) {
      controller.enqueue(part);
    }
  }
  return { doStream, output };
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

/**
 * An answer of the mock model that is one or more tool calls. A call gets a
 * new ID, or the ID that the test gives it.
 */
export function toolCallsAnswer(
  ...calls: { toolName: string; input: unknown; toolCallId?: string }[]
): ModelAnswer {
  return answer(
    calls.map(({ toolName, input, toolCallId: id }) => ({
      type: "tool-call",
      toolCallId: id ?? toolCallId(),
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
  return agentTransport(markdownAgent(model));
}

// AGENT-REVIEW (low): This transport makes the steps of the demo route with
// two differences: no `generateMessageId` (the client makes the IDs of the
// messages of the agent; only the server tests cover the IDs of the server),
// and a throw where the route answers 400. The doc of `transportOf` above says
// that a route uses `createAgentUIStreamResponse`; the demo route does not.
/**
 * A transport that gives the agent the messages of each request, without a
 * network, with the steps of a chat route of an app (see
 * `markdownToolkitDefinition`). `messageMetadata` is the option of a UI
 * message stream of the AI SDK.
 *
 * The `DirectChatTransport` of the AI SDK has no option for the data parts
 * of a request: with it, the model does not get them.
 */
export function agentTransport<Tools extends ToolSet>(
  agent: Agent<never, Tools>,
  options?: Pick<UIMessageStreamOptions<UIMessage>, "messageMetadata">,
): ChatTransport<AgentMessage> {
  return {
    async sendMessages({ messages, abortSignal }) {
      const validated = await safeValidateUIMessages<AgentMessage>({
        messages,
        tools: agent.tools,
        dataSchemas: documentAgentDataSchemas,
      });
      if (!validated.success) {
        throw new Error("The messages of the chat are not valid");
      }
      const prompt = await convertToModelMessages<AgentMessage>(
        validated.data,
        {
          tools: agent.tools,
          ignoreIncompleteToolCalls: true,
          convertDataPart: markdownToolkitDefinition.convertDataPart,
        },
      );
      const result = await agent.stream({ prompt, abortSignal });
      return toUIMessageStream({
        ...options,
        stream: result.stream,
        originalMessages: validated.data,
        tools: agent.tools,
      });
    },
    // No stream stays open after a request.
    reconnectToStream: async () => null,
  };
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
    tools: markdownToolImplementations,
    messages,
  });
}

/**
 * The tool calls of the agent in the messages that have an output, in
 * sequence: not a call that waits for its output, and not a call that
 * failed with an exception. For the tests and the evals.
 */
export function toolCallsWithOutput(
  messages: readonly AgentMessage[],
): ToolCallWithOutput[] {
  return messages.flatMap((message) =>
    message.parts.flatMap((part) =>
      isStaticToolUIPart(part) && part.state === "output-available"
        ? [part]
        : [],
    ),
  );
}

/** A tool call of the agent with its output. */
type ToolCallWithOutput = Extract<
  ToolUIPart<InferUITools<typeof markdownToolDefinitions>>,
  { state: "output-available" }
>;

/** For each tool call of the chat that has an output: true if it applied or read, false if it failed. */
export function resultsOf(messages: AgentMessage[]): boolean[] {
  return toolCallsWithOutput(messages).map(
    ({ output }) => !("error" in output),
  );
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

/** The text of each tool result with an error that the model got in one model call. */
export function toolErrorTexts(call: ModelCall): string[] {
  return call.prompt.flatMap((message) =>
    message.role === "tool"
      ? message.content.flatMap((part) =>
          part.type === "tool-result" && part.output.type === "error-text"
            ? [part.output.value]
            : [],
        )
      : [],
  );
}

/**
 * The start of the text of a read of the editor for the model (see
 * `convertDataPart` of `markdownToolkitDefinition`).
 */
const READ_START =
  "Called the readDocument tool with the following input: {}\nResult of calling the readDocument tool:\n";

/**
 * The markdown of each read of the editor that the model got in the
 * messages of the user of one model call.
 */
export function documentReadTexts(call: ModelCall): string[] {
  return call.prompt.flatMap((message) =>
    message.role === "user" && typeof message.content !== "string"
      ? message.content.flatMap((part) =>
          part.type === "text" && part.text.startsWith(READ_START)
            ? [part.text.slice(READ_START.length)]
            : [],
        )
      : [],
  );
}

/** The texts of the last message of the user in the last model call. */
export function lastRequestTexts(model: MockLanguageModelV4): string[] {
  const prompt = model.doStreamCalls.at(-1)?.prompt ?? [];
  const request = prompt.filter((message) => message.role === "user").at(-1);
  if (request === undefined) {
    throw new Error("The model got no message of the user");
  }
  return request.content.flatMap((part) =>
    part.type === "text" ? [part.text] : [],
  );
}
