import type { InferToolInput, InferToolOutput, ToolSet } from "ai";

import type {
  ToolCallRecord,
  ToolImplementations,
  ToolTarget,
} from "./tool.js";

/**
 * Runs one tool call of an agent: the implementation of the tool with the
 * name of the call, as one step of the target. Returns the output of the
 * tool call, for the chat message of the call.
 *
 * `call` has the fields of a tool call of the AI SDK. `log` is the log of
 * the run: its earlier tool calls that have an output. `runChatToolCall`
 * makes the log for a tool call of a chat, and calls this function.
 *
 * @internal
 */
export function runToolCall<
  Definitions extends ToolSet,
  Name extends keyof Definitions,
>(
  implementations: ToolImplementations<Definitions>,
  target: ToolTarget,
  call: {
    toolName: Name;
    input: InferToolInput<Definitions[Name]>;
    toolCallId: string;
  },
  log: readonly ToolCallRecord<Definitions>[],
): Promise<InferToolOutput<Definitions[Name]>> {
  return target.step(
    (editor) => implementations[call.toolName](editor, call.input, log),
    call.toolCallId,
  );
}
