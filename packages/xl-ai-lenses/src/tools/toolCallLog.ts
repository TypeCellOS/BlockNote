import {
  getStaticToolName,
  isStaticToolUIPart,
  type ToolSet,
  type UIMessage,
} from "ai";

import type { ToolCallRecord } from "./tool.js";

/**
 * The log of a run, from the messages of its chat: the tool calls of the
 * tools of `tools` that have an output, in sequence. The messages are the
 * only place that has the log, thus a run can continue in each place that
 * has the messages (see `ToolImplementation`).
 *
 * `tools` gives the names of the tools: their definitions, or their
 * implementations. A tool call without an output is not in the log: a call
 * that waits for its output, and a call with an error. A call of a tool
 * that is not in `tools` (a different tool of the app) is not in it.
 *
 * The messages must be the messages as they are now (see
 * `runChatToolCall`, which makes the log for each tool call of a chat).
 *
 * @internal
 */
export function toolCallLog<Definitions extends ToolSet>(
  messages: readonly UIMessage[],
  tools: Record<keyof Definitions, unknown>,
): ToolCallRecord<Definitions>[] {
  const log: ToolCallRecord<Definitions>[] = [];
  for (const message of messages) {
    for (const part of message.parts) {
      if (
        isStaticToolUIPart(part) &&
        part.state === "output-available" &&
        Object.hasOwn(tools, getStaticToolName(part))
      ) {
        // The chat has the input that the AI SDK examined, and the output
        // that the implementation of the tool gave: their types are the
        // types of the definition.
        log.push({
          toolName: getStaticToolName(part),
          input: part.input,
          output: part.output,
        } as ToolCallRecord<Definitions>);
      }
    }
  }
  return log;
}
