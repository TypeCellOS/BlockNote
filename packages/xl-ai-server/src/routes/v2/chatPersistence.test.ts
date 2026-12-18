import type { UIMessage } from "ai";
import { describe, expect, it } from "vite-plus/test";

import { chatPersistenceRoute, saveChat } from "./chatPersistence.js";

// The store of the chats of the document agent: `saveChat`, and the routes
// that make a chat and give the messages of a chat. The store is in the
// memory of the module, thus each test uses its own ID of a chat. The tests
// of the chat route (`chat.test.ts`) state what that route saves.

function message(id: string, text: string): UIMessage {
  return { id, role: "user", parts: [{ type: "text", text }] };
}

/** The answer of the route for a chat. */
async function load(chatId: string): Promise<unknown> {
  const response = await chatPersistenceRoute.request(`/${chatId}`);
  expect(response.status).toBe(200);
  return response.json();
}

describe("the chats of the document agent", () => {
  it("makes a new chat with an ID of the server, with no message", async () => {
    const response = await chatPersistenceRoute.request("/", {
      method: "POST",
    });

    expect(response.status).toBe(201);
    const { id } = (await response.json()) as { id: string };
    expect(id).toEqual(expect.any(String));
    expect(await load(id)).toEqual({ messages: [] });
  });

  it("gives each new chat its own ID", async () => {
    const make = () => chatPersistenceRoute.request("/", { method: "POST" });

    const [first, second] = await Promise.all([make(), make()]);

    expect((await first.json()).id).not.toBe((await second.json()).id);
  });

  it("answers 404 for a chat that the server did not make", async () => {
    const response = await chatPersistenceRoute.request("/unknown");

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "not-found" });
  });

  it("gives the saved messages of a chat by the ID of the chat", async () => {
    const messages = [message("m1", "First."), message("m2", "Second.")];

    saveChat("chat-saved", messages);

    expect(await load("chat-saved")).toEqual({ messages });
  });

  it("replaces the messages of a chat with those of its next save", async () => {
    saveChat("chat-replaced", [message("m1", "First.")]);

    saveChat("chat-replaced", [message("m2", "Second.")]);

    expect(await load("chat-replaced")).toEqual({
      messages: [message("m2", "Second.")],
    });
  });

  it("keeps the chats of two IDs apart", async () => {
    saveChat("chat-one", [message("m1", "First.")]);
    saveChat("chat-two", [message("m2", "Second.")]);

    expect(await load("chat-one")).toEqual({
      messages: [message("m1", "First.")],
    });
    expect(await load("chat-two")).toEqual({
      messages: [message("m2", "Second.")],
    });
  });
});
