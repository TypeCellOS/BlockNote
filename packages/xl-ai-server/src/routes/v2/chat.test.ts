import {
  convertArrayToReadableStream,
  type MockLanguageModelV4,
} from "ai/test";
import { afterAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { chatRoute } from "./chat.js";
import { chatPersistenceRoute, createChat } from "./chatPersistence.js";

// The chat route of the document agent. The provider of the model is an
// external service: the mock model of the AI SDK is in the place of the
// model of OpenAI. Each test gives the mock model its answers, and reads
// the calls that the model got. The store of the chats is in the memory of
// its module, thus each test uses its own chat.

type ModelCall = MockLanguageModelV4["doStreamCalls"][number];
type ModelAnswer = Awaited<ReturnType<MockLanguageModelV4["doStream"]>>;
type StreamPart =
  ModelAnswer["stream"] extends ReadableStream<infer Part> ? Part : never;

const mock = await vi.hoisted(async () => {
  // The models make the agent of each built-in model whose API key the
  // server has, when their module loads (see `models.ts`).
  vi.stubEnv("OPENAI_API_KEY", "a key of the tests");
  const { MockLanguageModelV4 } = await import("ai/test");
  /**
   * The answers of the next model calls. An answer that needs its call (for
   * example the stop signal) is a function that gets it.
   */
  const answers: (ModelAnswer | ((call: ModelCall) => ModelAnswer))[] = [];
  const model = new MockLanguageModelV4({
    doStream: async (call) => {
      const next = answers.shift();
      if (next === undefined) {
        throw new Error("The mock model has no answer for this call");
      }
      return typeof next === "function" ? next(call) : next;
    },
  });
  return { answers, model };
});

vi.mock("@ai-sdk/openai", () => ({ createOpenAI: () => () => mock.model }));

beforeEach(() => {
  mock.answers.length = 0;
  mock.model.doStreamCalls.length = 0;
});

afterAll(() => {
  vi.unstubAllEnvs();
});

const MODEL = "openai/gpt-6-luna";

/** One answer of the mock model: its parts, and the end of the answer. */
function answer(parts: StreamPart[], end: "stop" | "tool-calls"): ModelAnswer {
  return {
    stream: convertArrayToReadableStream<StreamPart>([
      ...parts,
      {
        type: "finish",
        finishReason: { unified: end, raw: undefined },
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
    ]),
  };
}

/** An answer of the mock model that is a text. */
function textAnswer(text: string): ModelAnswer {
  return answer(
    [
      { type: "text-start", id: "text-1" },
      { type: "text-delta", id: "text-1", delta: text },
      { type: "text-end", id: "text-1" },
    ],
    "stop",
  );
}

/** An answer of the mock model that is one call of `editText`. */
function editAnswer(toolCallId: string, input: EditInput): ModelAnswer {
  return answer(
    [
      {
        type: "tool-call",
        toolCallId,
        toolName: "editText",
        input: JSON.stringify(input),
      },
    ],
    "tool-calls",
  );
}

/**
 * An answer whose stream gives the start of a text, and then nothing: it
 * does not end until the request stops.
 */
function openTextAnswer(text: string) {
  return ({ abortSignal }: ModelCall): ModelAnswer => ({
    stream: new ReadableStream<StreamPart>({
      start(controller) {
        controller.enqueue({ type: "text-start", id: "text-1" });
        controller.enqueue({ type: "text-delta", id: "text-1", delta: text });
        abortSignal?.addEventListener("abort", () =>
          controller.error(abortSignal.reason),
        );
      },
    }),
  });
}

type EditInput = { old: string; new: string; reason: string };

const titleEdit: EditInput = {
  old: "Title",
  new: "New title",
  reason: "A clearer title.",
};

function userMessage(id: string, text: string) {
  return { id, role: "user", parts: [{ type: "text", text }] };
}

/** The state of a tool call in a message: without its output, or with it. */
type ToolCallState =
  | { state: "input-available" }
  | { state: "output-available"; output: unknown };

/** A message of the agent with one call of `editText`, in the given state. */
function editMessage(id: string, toolCallId: string, state: ToolCallState) {
  return {
    id,
    role: "assistant",
    parts: [
      { type: "step-start" },
      { type: "tool-editText", toolCallId, input: titleEdit, ...state },
    ],
  };
}

/** The IDs that the server made for the chats of the tests, by the names of the chats in the tests. */
const chatIds = new Map<string, string>();

/**
 * The ID of the chat with this name in a test. The server makes the chat at
 * the first use of the name, as for a page that opens a new chat.
 */
function chatIdOf(name: string): string {
  let id = chatIds.get(name);
  if (id === undefined) {
    id = createChat();
    chatIds.set(name, id);
  }
  return id;
}

/** A request of a chat: the chat by its name in the test, and the messages. */
type ChatRequest = { id?: string; messages: unknown };

/** Sends a request of a chat to the chat route. The request names the model of the tests. */
function post({ id, messages }: ChatRequest, signal?: AbortSignal) {
  return chatRoute.request("/", {
    method: "POST",
    signal,
    body: JSON.stringify({
      model: MODEL,
      id: id === undefined ? undefined : chatIdOf(id),
      messages,
    }),
  });
}

type Chunk = { type: string; messageId?: string; delta?: string };

/** Sends a request of a chat, and reads its response to the end: the status, and the chunks of the stream. */
async function send(body: ChatRequest) {
  const response = await post(body);
  const stream = await response.text();
  const chunks: Chunk[] = stream
    .split("\n\n")
    .filter((event) => event.startsWith("data: {"))
    .map((event) => JSON.parse(event.slice("data: ".length)));
  return { status: response.status, chunks };
}

type SavedMessage = { id: string; role: string; parts: SavedPart[] };
type SavedPart = { type: string; text?: string; state?: string };

/** The messages that the server has for the chat with this name in a test. */
async function savedMessages(name: string): Promise<SavedMessage[]> {
  const response = await chatPersistenceRoute.request(`/${chatIdOf(name)}`);
  expect(response.status).toBe(200);
  const saved: { messages: SavedMessage[] } = await response.json();
  return saved.messages;
}

/** The texts of the last message of the user that the model got in a model call. */
function requestTexts({ prompt }: ModelCall): string[] {
  const request = prompt.filter(({ role }) => role === "user").at(-1);
  if (request?.role !== "user") {
    throw new Error("The model got no message of the user");
  }
  return request.content.flatMap((part) =>
    part.type === "text" ? [part.text] : [],
  );
}

/** The role of each message, with the type of each part and its text or its state. */
function summaryOf(messages: SavedMessage[]) {
  return messages.map(({ role, parts }) => [
    role,
    ...parts
      .filter(({ type }) => type !== "step-start")
      .map(({ type, text, state }) => `${type}: ${text ?? state}`),
  ]);
}

describe("the chat route of the document agent", () => {
  it("leaves a tool call that has no output out of the request to the model, and the request works", async () => {
    mock.answers.push(textAnswer("Done."));

    const sent = await send({
      id: "chat-no-output",
      messages: [
        userMessage("user-1", "Change the title."),
        // The page closed before it ran this tool call.
        editMessage("agent-1", "call-1", { state: "input-available" }),
        userMessage("user-2", "Continue."),
      ],
    });

    expect(sent.status).toBe(200);
    expect(sent.chunks).not.toContainEqual(
      expect.objectContaining({ type: "error" }),
    );
    expect(sent.chunks).toContainEqual(
      expect.objectContaining({ type: "text-delta", delta: "Done." }),
    );
    // The model gets the two messages of the user, and not the tool call.
    expect(mock.model.doStreamCalls).toHaveLength(1);
    const [{ prompt }] = mock.model.doStreamCalls;
    expect(prompt.filter(({ role }) => role === "user")).toHaveLength(2);
    expect(JSON.stringify(prompt)).not.toContain("call-1");
  });

  it("answers 400 for a request that does not name its chat, and makes no model call", async () => {
    const sent = await send({
      messages: [userMessage("message-1", "Say hello.")],
    });

    expect(sent.status).toBe(400);
    expect(mock.model.doStreamCalls).toHaveLength(0);
  });

  it("answers 404 for a chat that the server did not make, and makes no model call", async () => {
    const response = await chatRoute.request("/", {
      method: "POST",
      body: JSON.stringify({
        model: MODEL,
        id: "a chat of a different server",
        messages: [userMessage("message-1", "Say hello.")],
      }),
    });

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "not-found" });
    expect(mock.model.doStreamCalls).toHaveLength(0);
  });

  it("gives the model the text of the data parts of a request, at their place in the message, and saves the data parts", async () => {
    mock.answers.push(textAnswer("Done."));
    const parts = [
      {
        type: "data-selection",
        data: { type: "cursor", markdown: "One two.", textBefore: "One" },
      },
      { type: "text", text: "Make it shorter." },
    ];

    const sent = await send({
      id: "chat-data-parts",
      messages: [{ id: "message-1", role: "user", parts }],
    });

    expect(sent.status).toBe(200);
    const texts = requestTexts(mock.model.doStreamCalls[0]);
    expect(texts.map((text) => text.split("\n")[0])).toEqual([
      "The cursor of the user is in a block of the document. If the request is about a place in the document, it is about this place.",
      "Make it shorter.",
    ]);
    const [saved] = await savedMessages("chat-data-parts");
    expect(saved.parts).toEqual(parts);
  });

  it("answers 400 for a request with a data part that is not valid, and makes no model call", async () => {
    const sent = await send({
      id: "chat-wrong-data",
      messages: [
        {
          id: "message-1",
          role: "user",
          parts: [
            { type: "data-selection", data: { type: "text" } },
            { type: "text", text: "Make it shorter." },
          ],
        },
      ],
    });

    expect(sent.status).toBe(400);
    expect(mock.model.doStreamCalls).toHaveLength(0);
  });

  it("gives the model a tool call with its output as the text of the tool, not as JSON", async () => {
    mock.answers.push(textAnswer("Done."));

    const sent = await send({
      id: "chat-tool-output",
      messages: [
        userMessage("user-1", "Change the title."),
        editMessage("agent-1", "call-1", {
          state: "output-available",
          output: { changed: true, notes: [], documentHash: "a hash" },
        }),
      ],
    });

    expect(sent.status).toBe(200);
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

  it("answers 400 for a data part of an app, for a tool call with a wrong input, and for parts that are not a list, and makes no model call", async () => {
    const requests = [
      [
        {
          id: "message-1",
          role: "user",
          parts: [{ type: "data-of-the-app", data: {} }],
        },
      ],
      [
        {
          id: "message-1",
          role: "assistant",
          parts: [
            {
              type: "tool-editText",
              toolCallId: "call-1",
              state: "input-available",
              input: { old: 1 },
            },
          ],
        },
      ],
      [{ id: "message-1", role: "user", parts: "no parts" }],
    ];

    for (const [index, messages] of requests.entries()) {
      const sent = await send({ id: `chat-not-valid-${index}`, messages });
      expect(sent.status, JSON.stringify(messages)).toBe(400);
    }
    expect(mock.model.doStreamCalls).toHaveLength(0);
  });

  it("saves the messages of a chat at the end of a response, with the answer of the agent", async () => {
    mock.answers.push(textAnswer("Hello."));

    const sent = await send({
      id: "chat-answer",
      messages: [userMessage("message-1", "Say hello.")],
    });

    expect(sent.status).toBe(200);
    const saved = await savedMessages("chat-answer");
    expect(summaryOf(saved)).toEqual([
      ["user", "text: Say hello."],
      ["assistant", "text: Hello."],
    ]);
    expect(saved[0].id).toBe("message-1");
  });

  it("gives a new message of the agent an ID of the server: the response and the saved chat have the same ID", async () => {
    mock.answers.push(textAnswer("Hello."));

    const sent = await send({
      id: "chat-message-id",
      messages: [userMessage("message-1", "Say hello.")],
    });

    const start = sent.chunks.find(({ type }) => type === "start");
    expect(start?.messageId).toEqual(expect.any(String));
    const saved = await savedMessages("chat-message-id");
    expect(saved[1].id).toBe(start?.messageId);
  });

  it("saves a tool call of the agent without its output, and then with the output that the next request has, as one message", async () => {
    mock.answers.push(editAnswer("call-1", titleEdit), textAnswer("Done."));
    const request = userMessage("message-1", "Change the title.");

    // The first model call: the agent calls a tool. The editor runs the
    // tool, thus the route does not have the output.
    await send({ id: "chat-tool", messages: [request] });
    const first = await savedMessages("chat-tool");
    expect(summaryOf(first)).toEqual([
      ["user", "text: Change the title."],
      ["assistant", "tool-editText: input-available"],
    ]);

    // The next request of the chat has the output of the editor.
    const withOutput = editMessage(first[1].id, "call-1", {
      state: "output-available",
      output: { changed: true, notes: [], documentHash: "a hash" },
    });
    await send({ id: "chat-tool", messages: [request, withOutput] });

    expect(summaryOf(await savedMessages("chat-tool"))).toEqual([
      ["user", "text: Change the title."],
      ["assistant", "tool-editText: output-available", "text: Done."],
    ]);
  });

  it("adds the part of the chat that a request sends to the saved chat: the model gets the full conversation", async () => {
    mock.answers.push(textAnswer("Hello."), textAnswer("Fine."));
    await send({
      id: "chat-part",
      messages: [userMessage("message-1", "Say hello.")],
    });

    // The second request sends only its new message.
    const sent = await send({
      id: "chat-part",
      messages: [userMessage("message-2", "How are you?")],
    });

    expect(sent.status).toBe(200);
    const userTexts = mock.model.doStreamCalls[1].prompt.flatMap((message) =>
      message.role === "user"
        ? message.content.flatMap((part) =>
            part.type === "text" ? [part.text] : [],
          )
        : [],
    );
    expect(userTexts).toEqual(["Say hello.", "How are you?"]);
    expect(summaryOf(await savedMessages("chat-part"))).toEqual([
      ["user", "text: Say hello."],
      ["assistant", "text: Hello."],
      ["user", "text: How are you?"],
      ["assistant", "text: Fine."],
    ]);
  });

  it("keeps the exchange of a different tab of the chat: the new messages of a tab with an older chat come after it", async () => {
    mock.answers.push(
      textAnswer("Hello."),
      textAnswer("From A."),
      textAnswer("From B."),
    );
    const first = userMessage("message-1", "Say hello.");
    await send({ id: "chat-tabs", messages: [first] });
    const [, answer] = await savedMessages("chat-tabs");
    // Tab A and tab B have the chat with its first exchange.

    await send({
      id: "chat-tabs",
      messages: [first, answer, userMessage("message-a", "Request of A.")],
    });
    await send({
      id: "chat-tabs",
      messages: [first, answer, userMessage("message-b", "Request of B.")],
    });

    expect(summaryOf(await savedMessages("chat-tabs"))).toEqual([
      ["user", "text: Say hello."],
      ["assistant", "text: Hello."],
      ["user", "text: Request of A."],
      ["assistant", "text: From A."],
      ["user", "text: Request of B."],
      ["assistant", "text: From B."],
    ]);
  });

  it("answers 400 for messages without an ID, and makes no model call", async () => {
    const sent = await send({
      id: "chat-no-id",
      messages: [{ role: "user", parts: [{ type: "text", text: "Hello." }] }],
    });

    expect(sent.status).toBe(400);
    expect(mock.model.doStreamCalls).toHaveLength(0);
  });

  it("saves what arrived when the client stops in the middle of a response", async () => {
    mock.answers.push(openTextAnswer("The new"));
    const stop = new AbortController();
    const response = await post(
      { id: "chat-stop", messages: [userMessage("message-1", "Write.")] },
      stop.signal,
    );
    const reader = response.body?.getReader();
    if (reader === undefined) {
      throw new Error("The response has no stream");
    }
    // The client reads the start of the answer, and then stops.
    let stream = "";
    while (!stream.includes("The new")) {
      const { value } = await reader.read();
      stream += new TextDecoder().decode(value);
    }

    stop.abort();
    // The rest of the response: its end after the stop.
    while (!(await reader.read()).done) {
      // The test does not read these chunks.
    }

    await expect
      .poll(async () => summaryOf(await savedMessages("chat-stop")))
      .toEqual([
        ["user", "text: Write."],
        ["assistant", "text: The new"],
      ]);
  });
});
