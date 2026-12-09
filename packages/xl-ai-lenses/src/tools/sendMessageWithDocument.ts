import {
  type CreateUIMessage,
  type DataUIPart,
  generateId,
  type TextUIPart,
  type UIMessage,
} from "ai";

import type { DocumentAgentDataTypes } from "../definitions/index.js";
import type { DocumentAgentChat } from "./documentAgentChat.js";
import { markdownTools, seenIn } from "./markdownTools.js";
import { runToolCall } from "./runToolCall.js";
import type { ToolTarget } from "./tool.js";

/**
 * Sends a message of the user to the agent of the markdown tools, with the
 * current document: the send of `agent.send` (see the document agent
 * extension), and of the evals.
 *
 * As with `chat.sendMessage`, the message is a text or its parts. The
 * parts are text parts, and the data parts that the editor adds to a
 * request (`DocumentAgentDataTypes`). For these data parts, the message
 * type of the chat must have the data types `DocumentAgentDataTypes` (the
 * compiler checks it, see `DocumentAgentChat`), and the chat route must
 * give the model their text (`convertDocumentAgentDataPart`, see
 * `markdownToolkit`).
 *
 * The editor reads the document for the agent, if the agent does not have
 * the current document from an earlier read or from its own changes. The
 * read is a data part of the message of the user (`data-document`, the
 * output of the tool `readDocument`), and the chat route makes the text for
 * the model from it (`convertDocumentAgentDataPart`). Thus the agent has the
 * document in its first model call, and needs no model call for the read.
 *
 * Decided from the evals of 9 December 2026 (see "The read of the editor as
 * text" in `evals/EXPERIMENTS.md`): before, the read was a call of
 * `readDocument` in a message of the agent, as if the agent made it. The
 * text in the message of the user passed as many trials or more, and a
 * request has one message.
 *
 * The tools of the chat must have the tool `readDocument`.
 */
export async function sendMessageWithDocument<Message extends UIMessage>(
  chat: DocumentAgentChat<Message>,
  target: ToolTarget,
  message: UserMessage,
): Promise<void> {
  const documentPart = await documentPartToSend(chat.messages, target);
  // A copy: the parts of `message` belong to the caller.
  const parts: RequestPart[] = [...partsOf(message)];
  if (documentPart !== undefined) {
    parts.push(documentPart);
  }
  // The message type of the chat has the data types `DocumentAgentDataTypes`
  // (see `DocumentAgentChat`), thus these parts are parts of its messages. The
  // compiler cannot see it in this generic function: TypeScript has no
  // lower bound for a type parameter.
  await chat.sendMessage({ parts } as CreateUIMessage<Message>);
}

/**
 * A part of the message of a request: a text, or a data part that the
 * editor adds to the request (see `DocumentAgentDataTypes`).
 */
export type RequestPart = TextUIPart | DataUIPart<DocumentAgentDataTypes>;

/** A message of the user: a text, or its parts. */
type UserMessage =
  | { text: string; parts?: never }
  | { parts: RequestPart[]; text?: never };

/** The parts of a message: a text is one part. */
function partsOf(message: UserMessage): RequestPart[] {
  if (message.parts !== undefined) {
    return message.parts;
  }
  return [{ type: "text", text: message.text }];
}

/**
 * The read of the document for the next message of the user: the output
 * of `readDocument` on the target, as the part `data-document`. Gives
 * `undefined` if the agent has the current document from an earlier read
 * or from its own changes: a second copy of the document in the chat only
 * costs tokens.
 *
 * `messages` are the messages of the chat before the message of the user.
 */
async function documentPartToSend(
  messages: readonly UIMessage[],
  target: ToolTarget,
): Promise<RequestPart | undefined> {
  const output = await runToolCall(
    markdownTools,
    target,
    // The ID of the step of the target: a read makes no change, thus no
    // target keeps this ID.
    { toolName: "readDocument", input: {}, toolCallId: `read-${generateId()}` },
    messages,
  );
  if (seenIn(messages) === output.documentHash) {
    return undefined;
  }
  return { type: "data-document", data: output };
}
