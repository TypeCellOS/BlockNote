import type { AbstractChat, InferToolInput, ToolSet, UIMessage } from "ai";

import { runToolCall } from "./runToolCall.js";
import type { ToolImplementations, ToolTarget } from "./tool.js";
import { toolCallLog } from "./toolCallLog.js";

/**
 * Runs one tool call of a chat of the AI SDK in the editor, and gives its
 * output to the chat. It is for the `onToolCall` of the chat of an app:
 *
 * ```ts
 * const chat: Chat<Message> = new Chat<Message>({
 *   onToolCall: async ({ toolCall }) => {
 *     await runChatToolCall(chat, toolCall, { tools: markdownTools, target });
 *   },
 * });
 * ```
 *
 * Returns false, and does nothing, if the tool call is not a call of a tool
 * of `tools`: the app runs its other tools.
 *
 * `chat` must be a `Chat` object: its messages are the messages as they
 * are at this moment. The function makes the log of the run from them for
 * each tool call. Thus a second tool call of one answer has the output of
 * the first call in its log, and a run is correct after a reload and after
 * the app removed messages. A component gets the same chat with
 * `useChat({ chat })`. The value of that hook is not a `Chat` object, and
 * the compiler refuses it here: its messages are those of the last render.
 */
export async function runChatToolCall<
  Definitions extends ToolSet,
  Message extends UIMessage,
>(
  chat: AbstractChat<Message>,
  toolCall: {
    toolName: string;
    input: unknown;
    toolCallId: string;
    dynamic?: boolean;
  },
  options: { tools: ToolImplementations<Definitions>; target: ToolTarget },
): Promise<boolean> {
  const { tools, target } = options;
  if (toolCall.dynamic === true || !Object.hasOwn(tools, toolCall.toolName)) {
    return false;
  }
  const log = toolCallLog<Definitions>(chat.messages, tools);
  const output = await runToolCall(
    tools,
    target,
    // The tool call is a call of a tool of `tools`, and the AI SDK examined
    // its input against the schema of that tool in the model call.
    toolCall as {
      toolName: keyof Definitions;
      input: InferToolInput<Definitions[keyof Definitions]>;
      toolCallId: string;
    },
    log,
  );
  // No `await`: the chat adds the output after its `onToolCall` returns,
  // thus an `await` here waits for the chat itself.
  void chat.addToolOutput({
    tool: toolCall.toolName,
    toolCallId: toolCall.toolCallId,
    output,
  } as Parameters<typeof chat.addToolOutput>[0]);
  return true;
}
