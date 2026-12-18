import type { UIMessage } from "ai";

// The part of a chat that a request sends to a server that keeps the chat
// (the persistence recipe of the AI SDK, "Sending only the last message").
// The recipe sends the last message. But the editor adds the outputs of the
// tool calls to a message that the server has already, also after a stop,
// and a message of the user that failed before the server got it must go
// again with the next request. Thus a request sends the messages from the
// last turn that has an answer of the model, and the server replaces each
// message that it has with the same ID, and adds each other message.

/**
 * The messages of a chat that a request sends to a server that keeps the
 * chat: from the message of the user of the last turn that has an answer
 * of the model, to the end. A turn is a message of the user with the
 * messages of the agent after it.
 *
 * - A turn that failed before the server got it has no answer: it is in
 *   the messages, also after more failures.
 * - The turn of a stop has an answer: its message with the outputs that the
 *   editor added after the stop is in the messages.
 *
 * Gives each message if no turn has an answer, for example for the first
 * request of a chat. Use it in `prepareSendMessagesRequest` of the
 * transport of the chat.
 */
export function messagesToSend<Message extends UIMessage>(
  messages: readonly Message[],
): Message[] {
  // Only the model makes a message of the agent: an answer.
  const answer = messages.findLastIndex(({ role }) => role === "assistant");
  const turn = messages.findLastIndex(
    ({ role }, index) => role === "user" && index < answer,
  );
  // No answer, or no message of the user before it: each message.
  return messages.slice(Math.max(turn, 0));
}
