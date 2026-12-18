import type { UIMessage } from "ai";

import { addressPart, writeAddressPart } from "./address.js";
import { fetchAnswer } from "./fetchAnswer.js";

// The chat of a page of the example. A chat is private, and it is apart
// from the document and its open changes: the chat route of the BlockNote
// AI server saves its messages by the ID of the chat (the persistence
// recipe of the AI SDK). The server makes the ID of a new chat, and the
// address of the page names the chat (`?chat=<ID>`): a reload, and a
// different tab with the same address, show the same chat. A page without
// a chat in its address starts a new chat.

/** A chat as the page gives it to its `Chat`: the ID, and the saved messages. */
export type SavedChat<Message extends UIMessage> = {
  id: string;
  messages: Message[];
};

/**
 * The chat of the address of the page with its saved messages, or
 * `network-error` if a request did not arrive. Without a chat in the
 * address, or for a chat that the server does not have (for example after a
 * restart of the server), the server makes a new chat, and the address then
 * names it. `chatsUrl` is the address of the chats on the server. Throws
 * for an answer of the server that the page does not expect: a fault of
 * the server.
 */
export async function openChatOfAddress<Message extends UIMessage>(
  chatsUrl: string,
): Promise<
  { error?: undefined; chat: SavedChat<Message> } | { error: "network-error" }
> {
  const id = addressPart("chat");
  if (id !== undefined) {
    const loaded = await loadChatMessages<Message>(chatsUrl, id);
    if (loaded.error === "network-error") {
      return loaded;
    }
    if (loaded.error === undefined) {
      return { chat: { id, messages: loaded.messages } };
    }
  }
  const created = await createChat(chatsUrl);
  if (created.error !== undefined) {
    return created;
  }
  writeAddressPart("chat", created.id);
  return { chat: { id: created.id, messages: [] } };
}

/** A new chat with an ID of the server, or `network-error`. */
async function createChat(
  chatsUrl: string,
): Promise<{ error?: undefined; id: string } | { error: "network-error" }> {
  const answer = await fetchAnswer(chatsUrl, { method: "POST" });
  if (answer.error !== undefined) {
    return answer;
  }
  if (answer.response.status !== 201) {
    throw new Error(`The chat was not made: status ${answer.response.status}`);
  }
  const { id } = (await answer.response.json()) as { id: unknown };
  if (typeof id !== "string") {
    throw new Error("The server gave a new chat with no ID");
  }
  return { id };
}

/**
 * The saved messages of a chat (none for a new chat). `not-found`: the
 * server does not have the chat. `network-error`: the request did not
 * arrive.
 */
async function loadChatMessages<Message extends UIMessage>(
  chatsUrl: string,
  chatId: string,
): Promise<
  | { error?: undefined; messages: Message[] }
  | { error: "not-found" }
  | { error: "network-error" }
> {
  const answer = await fetchAnswer(`${chatsUrl}/${encodeURIComponent(chatId)}`);
  if (answer.error !== undefined) {
    return answer;
  }
  if (answer.response.status === 404) {
    return { error: "not-found" };
  }
  if (!answer.response.ok) {
    throw new Error(`The chat did not load: status ${answer.response.status}`);
  }
  // Only the chat route saves these messages, after it examined them
  // against the tools of the agent.
  const saved = (await answer.response.json()) as { messages: Message[] };
  return { messages: saved.messages };
}
