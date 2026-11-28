import type { AbstractChat, UIMessage } from "ai";

import { readDocumentForAgent } from "./readDocumentForAgent.js";
import type { ToolTarget } from "./tool.js";

/**
 * Sends a message of the user to the agent of the markdown tools, with the
 * current document. Use it in the place of `chat.sendMessage({ text })`:
 *
 * ```ts
 * await sendMessageWithDocument(chat, target, { text });
 * ```
 *
 * The editor reads the document for the agent, if the agent does not have
 * the current document from an earlier read or from its own changes. The
 * read is a call of the tool `readDocument` with its output, in the chat
 * after the message of the user, as if the agent made it (the call has the
 * mark `toolMetadata.blocknote.calledBy: "editor"`). Thus the agent has the
 * document in its first model call, and needs no model call for the read.
 *
 * The read comes after the message of the user, not before it: that is the
 * order that a model makes itself, and each provider accepts it. Gemini
 * refuses a tool call that does not come after a message of the user or
 * after a tool result.
 *
 * The tools of the chat must have the tool `readDocument`.
 */
export async function sendMessageWithDocument<Message extends UIMessage>(
  chat: AbstractChat<Message>,
  target: ToolTarget,
  { text }: { text: string },
): Promise<void> {
  const messages = chat.messages;
  const user: UIMessage = {
    id: chat.generateId(),
    role: "user",
    parts: [{ type: "text", text }],
  };
  // A message with text parts only is a message of each chat.
  chat.messages = [...messages, user as Message];
  await readDocumentForAgent(chat, target);
  // A send without a message makes a request for the messages of the chat.
  // If the read is the last message, the answer of the agent continues it.
  await chat.sendMessage();
}
