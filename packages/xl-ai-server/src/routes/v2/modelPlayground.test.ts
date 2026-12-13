import {
  convertArrayToReadableStream,
  type MockLanguageModelV4,
} from "ai/test";
import { afterAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { modelPlaygroundRoute } from "./modelPlayground.js";

// The stateless chat route of the document agent in which each request
// names its model. The provider of the model is an external service: the
// mock model of the AI SDK is in the place of the model of OpenAI. The
// steps of the chat route have their tests in `regular.test.ts`.

type ModelAnswer = Awaited<ReturnType<MockLanguageModelV4["doStream"]>>;
type StreamPart =
  ModelAnswer["stream"] extends ReadableStream<infer Part> ? Part : never;

const mock = await vi.hoisted(async () => {
  // The models make the agent of each built-in model whose API key the
  // server has, when their module loads (see `models.ts`).
  vi.stubEnv("OPENAI_API_KEY", "a key of the tests");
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

vi.mock("@ai-sdk/openai", () => ({ createOpenAI: () => () => mock.model }));

beforeEach(() => {
  mock.answers.length = 0;
  mock.model.doStreamCalls.length = 0;
});

afterAll(() => {
  vi.unstubAllEnvs();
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

const messages = [
  { id: "message-1", role: "user", parts: [{ type: "text", text: "Hello." }] },
];

/** Sends a body to the route: the status, and the text of the response. */
async function send(body: string) {
  const response = await modelPlaygroundRoute.request("/", {
    method: "POST",
    body,
  });
  return { status: response.status, text: await response.text() };
}

describe("the chat route of the document agent with the model of the request", () => {
  it("gives the request to the agent of the model that the body names", async () => {
    mock.answers.push(textAnswer("Hello."));

    const sent = await send(
      JSON.stringify({ model: "openai/gpt-6-luna", messages }),
    );

    expect(sent.status).toBe(200);
    expect(sent.text).toContain('"delta":"Hello."');
    expect(mock.model.doStreamCalls).toHaveLength(1);
  });

  it("answers 400 for a model that the server does not have, and makes no model call", async () => {
    const sent = await send(
      JSON.stringify({ model: "a model of a different server", messages }),
    );

    expect(sent.status).toBe(400);
    expect(JSON.parse(sent.text)).toEqual({
      error: "The request does not name a model of this server",
    });
    expect(mock.model.doStreamCalls).toHaveLength(0);
  });

  it("answers 400 for a body that is not JSON with a model, and makes no model call", async () => {
    const bodies = ["not JSON", JSON.stringify({ messages })];

    for (const body of bodies) {
      const sent = await send(body);
      expect(sent.status, body).toBe(400);
    }
    expect(mock.model.doStreamCalls).toHaveLength(0);
  });
});
