import { generateId, type UIMessage } from "ai";
import { Hono } from "hono";

export const chatPersistenceRoute = new Hono();

/**
 * The chats of the document agent: the messages of each chat, by the ID of
 * the chat. The route `POST /` makes a new chat, and `GET /:id` gives the
 * messages of a chat to a page. It is the persistence recipe of the AI SDK
 * ("Starting a new chat", and "Sending only the last message"):
 * https://ai-sdk.dev/docs/ai-sdk-ui/chatbot-message-persistence
 *
 * The server makes the ID of each chat. Thus it knows each chat before its
 * first message, and it refuses a chat that it did not make (404
 * `not-found`), for example after a restart of the server.
 *
 * A request sends a part of its chat (see `messagesToSend` of the
 * package), and the chat route (`chat.ts`) adds it to the saved messages
 * (`messagesOfRequest`).
 *
 * The chat route saves the messages at the end of each response
 * (`saveChat`), and a page loads them here before it makes its `Chat`. A
 * chat is apart from the document and its open changes: it is private, and
 * a document can have more than one chat.
 *
 * The editor runs the tool calls of the agent. Thus a saved chat can have a
 * tool call with no output: the route gets the output with the next
 * request of the chat. The document has the changes, and a chat can have
 * an older state of a tool call.
 *
 * The store is in the memory of this process: the chats are gone after a
 * restart. The server has no users: who knows the ID of a chat can read it.
 * An app checks the user of a chat.
 */
const chats = new Map<string, UIMessage[]>();

/** Makes a new chat with no message, and gives its ID. */
export function createChat(): string {
  const id = generateId();
  chats.set(id, []);
  return id;
}

/**
 * Saves the messages of a chat: they replace the messages that the store
 * has for the ID. The chat route saves the messages of `messagesOfRequest`
 * with the response, thus a save keeps the messages of a different tab of
 * the chat. Two requests of one chat at the same time: the last save wins.
 */
export function saveChat(chatId: string, messages: UIMessage[]): void {
  chats.set(chatId, messages);
}

/**
 * The messages of a chat with the messages of a request (`sent`): each
 * message of the request replaces the saved message with the same ID, or
 * comes after the saved messages. A message of the request has a newer
 * state of a saved message, for example the outputs of its tool calls.
 *
 * `not-found`: the server did not make a chat with this ID (see
 * `createChat`). `invalid-messages`: the messages of the request are not a
 * list of messages with an ID. The chat route examines each message after
 * this step (`safeValidateUIMessages` of the AI SDK).
 */
export function messagesOfRequest(
  chatId: string,
  sent: unknown,
):
  | { error?: undefined; messages: unknown[] }
  | { error: "not-found" | "invalid-messages" } {
  const saved = chats.get(chatId);
  if (saved === undefined) {
    return { error: "not-found" };
  }
  if (!Array.isArray(sent) || !sent.every(hasId)) {
    return { error: "invalid-messages" };
  }
  const messages: { id: string }[] = [...saved];
  for (const message of sent) {
    const index = messages.findIndex(({ id }) => id === message.id);
    if (index === -1) {
      messages.push(message);
    } else {
      messages[index] = message;
    }
  }
  return { messages };
}

function hasId(value: unknown): value is { id: string } {
  return (
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    typeof value.id === "string"
  );
}

// A new chat, with an ID of the server.
chatPersistenceRoute.post("/", (c) => c.json({ id: createChat() }, 201));

// The messages of a chat. A new chat has no message.
chatPersistenceRoute.get("/:id", (c) => {
  const messages = chats.get(c.req.param("id"));
  if (messages === undefined) {
    return c.json({ error: "not-found" }, 404);
  }
  return c.json({ messages });
});
