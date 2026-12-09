import type { UIMessage } from "ai";
import { describe, expect } from "vite-plus/test";

import { messagesToSend } from "./messagesToSend.js";

// The part of a chat that a request sends to a server that keeps the chat.

/** A message of the user, with the read of the editor. */
function user(id: string): UIMessage {
  return {
    id,
    role: "user",
    parts: [
      { type: "text", text: id },
      {
        type: "data-document",
        data: { markdown: "# Title", documentHash: "hash" },
      },
    ],
  };
}

/** An answer of the model: a tool call with the output that the editor added, and a text. */
function answered(id: string): UIMessage {
  return {
    id,
    role: "assistant",
    parts: [
      {
        type: "tool-editText",
        toolCallId: `call-${id}`,
        state: "output-available",
        input: { old: "Title", new: "A new title", reason: "" },
        output: { changed: true, notes: [], documentHash: "hash" },
      },
      { type: "text", text: "Done." },
    ],
  };
}

function idsOf(messages: readonly UIMessage[]): string[] {
  return messages.map(({ id }) => id);
}

describe("messagesToSend", () => {
  it("gives each message if no turn has an answer of the model: the first request of a chat", () => {
    const messages = [user("u1")];

    expect(idsOf(messagesToSend(messages))).toEqual(["u1"]);
  });

  it("gives the last turn with an answer and the new turn: the outputs that the editor added later reach the server", () => {
    const messages = [
      user("u1"),
      answered("a1"),
      user("u2"),
      answered("a2"),
      user("u3"),
    ];

    expect(idsOf(messagesToSend(messages))).toEqual(["u2", "a2", "u3"]);
  });

  it("gives only the current turn for the request after the outputs of its tool calls", () => {
    const messages = [user("u1"), answered("a1"), user("u2"), answered("a2")];

    expect(idsOf(messagesToSend(messages))).toEqual(["u2", "a2"]);
  });

  it("gives each turn that failed before the server got it, also after two failures", () => {
    const messages = [
      user("u1"),
      answered("a1"),
      user("u2"),
      user("u3"),
      user("u4"),
    ];

    expect(idsOf(messagesToSend(messages))).toEqual([
      "u1",
      "a1",
      "u2",
      "u3",
      "u4",
    ]);
  });
});
