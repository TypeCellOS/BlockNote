import {
  convertArrayToReadableStream,
  type MockLanguageModelV4,
} from "ai/test";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { regularRoute } from "./regular.js";

// The stateless chat route of the document agent, with the model of the
// server. The provider of the model is an external service: the mock model
// of the AI SDK is in the place of the model of Anthropic. Each test gives
// the mock model its answers, and reads the calls that the model got.

type ModelCall = MockLanguageModelV4["doStreamCalls"][number];
type ModelAnswer = Awaited<ReturnType<MockLanguageModelV4["doStream"]>>;
type StreamPart =
  ModelAnswer["stream"] extends ReadableStream<infer Part> ? Part : never;

const mock = await vi.hoisted(async () => {
  const { MockLanguageModelV4 } = await import("ai/test");
  /** The answers of the next model calls. */
  const answers: ModelAnswer[] = [];
  const model = new MockLanguageModelV4({
    doStream: async () => {
      const next = answers.shift();
      if (next === undefined) {
        throw new Error("The mock model has no answer for this call");
      }
      return next;
    },
  });
  return { answers, model };
});

vi.mock("@ai-sdk/anthropic", () => ({ anthropic: () => mock.model }));

beforeEach(() => {
  mock.answers.length = 0;
  mock.model.doStreamCalls.length = 0;
});

/** An answer of the mock model that is a text. */
function textAnswer(text: string): ModelAnswer {
  const parts: StreamPart[] = [
    { type: "text-start", id: "text-1" },
    { type: "text-delta", id: "text-1", delta: text },
    { type: "text-end", id: "text-1" },
    {
      type: "finish",
      finishReason: { unified: "stop", raw: undefined },
      usage: {
        inputTokens: {
          total: 10,
          noCache: 10,
          cacheRead: undefined,
          cacheWrite: undefined,
        },
        outputTokens: { total: 5, text: 5, reasoning: undefined },
      },
    },
  ];
  return { stream: convertArrayToReadableStream<StreamPart>(parts) };
}

function userMessage(id: string, text: string) {
  return { id, role: "user", parts: [{ type: "text", text }] };
}

/** A message of the agent with one call of `editText`, without its output or with it. */
function editMessage(id: string, output?: unknown) {
  const input = { old: "Title", new: "New title", reason: "A clearer title." };
  let call: object = { state: "input-available" };
  if (output !== undefined) {
    call = { state: "output-available", output };
  }
  return {
    id,
    role: "assistant",
    parts: [
      { type: "step-start" },
      { type: "tool-editText", toolCallId: "call-1", input, ...call },
    ],
  };
}

type Chunk = { type: string; messageId?: string; delta?: string };

/** Sends a body to the route, and reads its response to the end: the status, and the chunks of the stream. */
async function send(body: string) {
  const response = await regularRoute.request("/", { method: "POST", body });
  const stream = await response.text();
  const chunks: Chunk[] = stream
    .split("\n\n")
    .filter((event) => event.startsWith("data: {"))
    .map((event) => JSON.parse(event.slice("data: ".length)));
  return { status: response.status, chunks };
}

/** The texts of the messages of the user that the model got in a model call. */
function userTexts({ prompt }: ModelCall): string[] {
  const texts: string[] = [];
  for (const message of prompt) {
    if (message.role !== "user") {
      continue;
    }
    for (const part of message.content) {
      if (part.type === "text") {
        texts.push(part.text);
      }
    }
  }
  return texts;
}

describe("the stateless chat route of the document agent", () => {
  it("gives the model the tools, the instructions and the text of the data parts, without a chat that the server made", async () => {
    mock.answers.push(textAnswer("Done."));
    const message = {
      id: "message-1",
      role: "user",
      parts: [
        {
          type: "data-selection",
          data: { type: "cursor", source: "One two.", textBefore: "One" },
        },
        { type: "text", text: "Make it shorter." },
      ],
    };

    // The body has no ID of a chat: the page keeps the chat.
    const sent = await send(JSON.stringify({ messages: [message] }));

    expect(sent.status).toBe(200);
    expect(sent.chunks).toContainEqual(
      expect.objectContaining({ type: "text-delta", delta: "Done." }),
    );
    const [call] = mock.model.doStreamCalls;
    expect(call.tools?.map((tool) => tool.name)).toEqual([
      "readDocument",
      "writeDocument",
      "editText",
      "replaceRange",
    ]);
    expect(call.prompt[0]).toEqual({
      role: "system",
      content: expect.stringContaining("You can read and change this document"),
    });
    expect(userTexts(call).map((text) => text.split("\n")[0])).toEqual([
      "The cursor of the user is in a block of the document. If the request is about a place in the document, it is about this place.",
      "Make it shorter.",
    ]);
  });

  it("leaves a tool call that has no output out of the request to the model, and the request works", async () => {
    mock.answers.push(textAnswer("Done."));

    const sent = await send(
      JSON.stringify({
        messages: [
          userMessage("user-1", "Change the title."),
          // The page stopped before it ran this tool call.
          editMessage("agent-1"),
          userMessage("user-2", "Continue."),
        ],
      }),
    );

    expect(sent.status).toBe(200);
    expect(sent.chunks).not.toContainEqual(
      expect.objectContaining({ type: "error" }),
    );
    const [{ prompt }] = mock.model.doStreamCalls;
    expect(JSON.stringify(prompt)).not.toContain("call-1");
  });

  it("continues the message of the agent whose tool calls have their outputs in the request", async () => {
    mock.answers.push(textAnswer("Done."));

    const sent = await send(
      JSON.stringify({
        messages: [
          userMessage("user-1", "Change the title."),
          editMessage("agent-1", {
            changed: true,
            notes: [],
            documentHash: "a hash",
          }),
        ],
      }),
    );

    expect(sent.status).toBe(200);
    // The answer goes into the message of the tool call, not into a new message.
    expect(sent.chunks).toContainEqual({ type: "start", messageId: "agent-1" });
    const [{ prompt }] = mock.model.doStreamCalls;
    const results = prompt.flatMap((message) =>
      message.role === "tool" ? message.content : [],
    );
    expect(results).toEqual([
      expect.objectContaining({
        type: "tool-result",
        toolCallId: "call-1",
        output: { type: "text", value: "OK." },
      }),
    ]);
  });

  it("answers 400 for a body that is not JSON with messages, and makes no model call", async () => {
    const bodies = ["not JSON", "null", JSON.stringify({ id: "chat-1" })];

    for (const body of bodies) {
      const sent = await send(body);
      expect(sent.status, body).toBe(400);
    }
    expect(mock.model.doStreamCalls).toHaveLength(0);
  });

  it("answers 400 for messages that are not valid, and makes no model call", async () => {
    const requests = [
      // Not a list.
      "no messages",
      // A data part of the editor with wrong data.
      [
        {
          id: "message-1",
          role: "user",
          parts: [{ type: "data-selection", data: { type: "text" } }],
        },
      ],
      // A data part that the editor does not add.
      [
        {
          id: "message-1",
          role: "user",
          parts: [{ type: "data-of-the-app", data: {} }],
        },
      ],
    ];

    for (const messages of requests) {
      const sent = await send(JSON.stringify({ messages }));
      expect(sent.status, JSON.stringify(messages)).toBe(400);
    }
    expect(mock.model.doStreamCalls).toHaveLength(0);
  });
});
