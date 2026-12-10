import type {
  AbstractChat,
  InferToolInput,
  InferToolOutput,
  ToolSet,
  UIMessage,
} from "ai";

import { runToolCall } from "./runToolCall.js";
import type { ToolImplementations, ToolTarget } from "./tool.js";

/**
 * Runs one tool call of a chat of the AI SDK in the editor, and gives its
 * output to the chat. It is for the `onToolCall` of the chat of an app:
 *
 * ```ts
 * const chat: Chat<Message> = new Chat<Message>({
 *   onToolCall: async ({ toolCall }) => {
 *     await runChatToolCall(chat, toolCall, {
 *       tools: markdownToolImplementations,
 *       target,
 *     });
 *   },
 * });
 * ```
 *
 * Returns false, and does nothing, if the tool call is not a call of a tool
 * of `tools`: the app runs its other tools.
 *
 * A throw of a tool is a fault of the code. The tool call then gets an
 * error output with a fixed text, so that the chat stays valid for each
 * later request, and the throw goes on to the caller: in the `onToolCall`
 * of a chat, the request ends with that error.
 *
 * `chat` must be a `Chat` object: its messages are the messages as they
 * are at this moment, and each tool call gets them. Thus a second tool call
 * of one answer has the output of the first call in its messages, and a run
 * is correct after a reload and after the app removed messages. A component gets the same chat with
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
  let output: InferToolOutput<Definitions[keyof Definitions]>;
  try {
    output = await runToolCall(
      tools,
      target,
      // The tool call is a call of a tool of `tools`, and the AI SDK
      // examined its input against the schema of that tool in the model
      // call.
      toolCall as {
        toolName: keyof Definitions;
        input: InferToolInput<Definitions[keyof Definitions]>;
        toolCallId: string;
      },
      chat.messages,
    );
  } catch (error) {
    // The form of the AI SDK for a tool of the client that fails. The text
    // is fixed: the message of the fault goes to no one.
    void chat.addToolOutput({
      tool: toolCall.toolName,
      toolCallId: toolCall.toolCallId,
      state: "output-error",
      errorText: TOOL_FAULT,
    } as Parameters<typeof chat.addToolOutput>[0]);
    throw error;
  }
  // No `await`: the chat adds the output after its `onToolCall` returns,
  // thus an `await` here waits for the chat itself.
  void chat.addToolOutput({
    tool: toolCall.toolName,
    toolCallId: toolCall.toolCallId,
    output,
  } as Parameters<typeof chat.addToolOutput>[0]);
  return true;
}

/** The text that the agent gets as the result of a tool call whose tool threw. */
const TOOL_FAULT =
  "This tool call failed: a fault in the app. Check the document to see if its change applied.";
