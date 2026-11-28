import { type AbstractChat, isStaticToolUIPart, type UIMessage } from "ai";

import type { markdownToolDefinitions } from "../definitions/index.js";
import { hashText } from "./hash.js";
import { markdownTools, seenIn } from "./markdownTools.js";
import { runToolCall } from "./runToolCall.js";
import type { ToolTarget } from "./tool.js";
import { toolCallLog } from "./toolCallLog.js";

/**
 * Reads the document for the agent of the markdown tools: adds a call of
 * the tool `readDocument`, with its output, at the end of the chat, as if
 * the agent made it. Thus the agent has the document in its next model
 * call, and needs no model call for the read.
 *
 * The read must come after the message of the user (see
 * `sendMessageWithDocument`, which calls this function).
 *
 * It adds nothing, and returns false, if the agent has the current document
 * from an earlier read or from its own changes: a second copy of the
 * document in the chat only costs tokens.
 *
 * The call has the mark `toolMetadata.blocknote.calledBy: "editor"`, so that
 * a person or an app that examines the chat can see that the model did not
 * make it. The model does not get the mark.
 *
 * The tools of the chat must have the tool `readDocument`.
 *
 * @internal
 */
export async function readDocumentForAgent<Message extends UIMessage>(
  chat: AbstractChat<Message>,
  target: ToolTarget,
): Promise<boolean> {
  const log = toolCallLog<typeof markdownToolDefinitions>(
    chat.messages,
    markdownTools,
  );
  const toolCallId = `read-${chat.generateId()}`;
  const output = await runToolCall(
    markdownTools,
    target,
    { toolName: "readDocument", input: {}, toolCallId },
    log,
  );
  if (seenIn(log) === hashText(output.markdown)) {
    return false;
  }
  // A message of the agent with one tool call that has its output: the
  // form that the chat makes for a tool call of the model.
  const message: UIMessage = {
    id: chat.generateId(),
    role: "assistant",
    parts: [
      {
        type: "tool-readDocument",
        toolCallId,
        state: "output-available",
        input: {},
        output,
        toolMetadata: CALLED_BY_EDITOR,
      },
    ],
  };
  // The tools of the chat have the tool `readDocument`, thus the message
  // is a message of the chat.
  chat.messages = [...chat.messages, message as Message];
  return true;
}

/** The mark of a tool call that the editor made for the agent. */
const CALLED_BY_EDITOR = { blocknote: { calledBy: "editor" } };

/**
 * True for a tool call that the editor made for the agent (see
 * `readDocumentForAgent`). The model did not make such a call.
 *
 * @internal
 */
export function isCallOfEditor(part: UIMessage["parts"][number]): boolean {
  if (!isStaticToolUIPart(part)) {
    return false;
  }
  const mark = part.toolMetadata?.blocknote;
  return (
    typeof mark === "object" &&
    mark !== null &&
    "calledBy" in mark &&
    mark.calledBy === "editor"
  );
}
