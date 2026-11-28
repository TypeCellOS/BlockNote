import { DirectChatTransport } from "ai";
import { convertArrayToReadableStream, MockLanguageModelV4 } from "ai/test";
import { describe, expect, vi } from "vite-plus/test";

import { testDocument, textsOf } from "../../testUtil.js";
import {
  brokenAnswer,
  cutOffAnswer,
  markdownAgent,
  textAnswer,
  titleEdit,
} from "../../testUtilChat.js";
import { markdownTools } from "../../tools/index.js";
import { createEvalChat } from "./evalChat.js";
import { measuredTransport, noStop } from "./testUtil.js";

// The chat of the evals, with the mock model in the place of a real model
// (see `testUtilChat.ts`).
//
// Browser tests: the markdown conversions of BlockNote need a DOM.

describe("createEvalChat", () => {
  it("sends a request as an app does it, and gives its messages and its measurements", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: false,
      initialContent: testDocument,
      trailingBlock: false,
    });
    const model = new MockLanguageModelV4({
      doStream: [titleEdit("Title", "A new title"), textAnswer("Done.")],
    });
    const evalChat = createEvalChat(
      editor,
      measuredTransport(markdownAgent(model)),
      markdownTools,
    );

    const request = await evalChat.send("Give it a new title.", noStop);

    expect(request.outcome).toBe("completed");
    expect(textsOf(editor.document)[0]).toBe("A new title");
    // The prompt, and one message of the agent. That message starts with
    // the read of the editor.
    expect(request.messages.map((message) => message.role)).toEqual([
      "user",
      "assistant",
    ]);
    expect(request.messages[1].parts[0]).toMatchObject({
      type: "tool-readDocument",
      toolMetadata: { blocknote: { calledBy: "editor" } },
    });
    // One entry for each model call: the edit, then the answer. The mock
    // model gives the same token counts for each answer.
    const modelCall = {
      model: "mock-model-id",
      responseMs: expect.any(Number),
      firstOutputMs: expect.any(Number),
      inputTokens: 10,
      outputTokens: 5,
      cachedInputTokens: 0,
      cacheWriteTokens: 0,
    };
    expect(request.modelCalls).toEqual([
      { ...modelCall, finishReason: "tool-calls" },
      { ...modelCall, finishReason: "stop" },
    ]);
    // The read of the editor and the edit ran in the tools.
    expect(request.toolMs).toBeGreaterThan(0);
    expect(request.toolMs).toBeLessThanOrEqual(request.durationMs);
    expect(request.firstChangeMs).toBeLessThanOrEqual(request.durationMs);
  });

  it("takes the cost and the attempts of a model call from the response of a gateway", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: false,
      initialContent: testDocument,
      trailingBlock: false,
    });
    // An answer as the Vercel AI Gateway gives it: the metadata of the
    // response has the cost as a text, and the routing.
    const model = new MockLanguageModelV4({
      doStream: async () => ({
        stream: convertArrayToReadableStream([
          { type: "text-start", id: "text-1" },
          { type: "text-delta", id: "text-1", delta: "It has three blocks." },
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
            providerMetadata: {
              gateway: {
                cost: "0.0000038",
                routing: {
                  finalProvider: "anthropic",
                  totalProviderAttemptCount: 1,
                },
              },
            },
          },
        ]),
      }),
    });
    const evalChat = createEvalChat(
      editor,
      measuredTransport(markdownAgent(model)),
      markdownTools,
    );

    const request = await evalChat.send("How many blocks has it?", noStop);

    expect(request.modelCalls).toMatchObject([
      { costUsd: 0.0000038, providerAttempts: 1 },
    ]);
  });

  it("gives each request only its own messages and measurements", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: false,
      initialContent: testDocument,
      trailingBlock: false,
    });
    const model = new MockLanguageModelV4({
      doStream: [
        titleEdit("Title", "A new title"),
        textAnswer("Done."),
        textAnswer("It has three blocks."),
      ],
    });
    const evalChat = createEvalChat(
      editor,
      measuredTransport(markdownAgent(model)),
      markdownTools,
    );
    await evalChat.send("Give it a new title.", noStop);

    const request = await evalChat.send("How many blocks has it?", noStop);

    // No read: the agent has the document from its own change.
    expect(request.messages.map((message) => message.role)).toEqual([
      "user",
      "assistant",
    ]);
    expect(request.messages[1].parts.map((part) => part.type)).not.toContain(
      "tool-readDocument",
    );
    expect(request.modelCalls).toHaveLength(1);
    expect(request.firstChangeMs).toBeUndefined();
  });

  it("gives the error of a request whose model call fails", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: false,
      initialContent: testDocument,
      trailingBlock: false,
    });
    const model = new MockLanguageModelV4({
      doStream: async () => {
        throw new Error("The provider refused the request.");
      },
    });
    const evalChat = createEvalChat(
      editor,
      measuredTransport(markdownAgent(model)),
      markdownTools,
    );

    const request = await evalChat.send("Give it a new title.", noStop);

    expect(request).toMatchObject({
      outcome: "failed",
      error: expect.any(Error),
      modelCalls: [],
    });
  });

  it("gives the error of a request whose model call fails in the middle of its answer", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: false,
      initialContent: testDocument,
      trailingBlock: false,
    });
    const model = new MockLanguageModelV4({
      doStream: [brokenAnswer("The provider stopped the answer.")],
    });
    const evalChat = createEvalChat(
      editor,
      measuredTransport(markdownAgent(model)),
      markdownTools,
    );

    const request = await evalChat.send("Give it a new title.", noStop);

    // A model call that failed has no measurements. The transport of the
    // tests gives a fixed text for each error, thus the message is not the
    // message of the provider.
    expect(request).toMatchObject({
      outcome: "failed",
      error: expect.any(Error),
      modelCalls: [],
    });
  });

  it("gives `truncated` for a request with an answer that the limit of the output tokens cut off", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: false,
      initialContent: testDocument,
      trailingBlock: false,
    });
    const model = new MockLanguageModelV4({
      doStream: [cutOffAnswer("The new title is")],
    });
    const evalChat = createEvalChat(
      editor,
      measuredTransport(markdownAgent(model)),
      markdownTools,
    );

    const request = await evalChat.send("Give it a new title.", noStop);

    expect(request.outcome).toBe("truncated");
  });

  it("stops a request at the signal of the caller", async ({ setupEditor }) => {
    const { editor } = await setupEditor({
      mountType: false,
      initialContent: testDocument,
      trailingBlock: false,
    });
    // A model that gives no answer. As a provider does, it ends its stream
    // with an error when the request stops.
    const model = new MockLanguageModelV4({
      doStream: async ({ abortSignal }) => ({
        stream: new ReadableStream({
          start(controller) {
            abortSignal?.addEventListener("abort", () =>
              controller.error(abortSignal.reason),
            );
          },
        }),
      }),
    });
    const evalChat = createEvalChat(
      editor,
      measuredTransport(markdownAgent(model)),
      markdownTools,
    );
    const caller = new AbortController();

    const sent = evalChat.send("Give it a new title.", caller.signal);
    await vi.waitFor(() => expect(model.doStreamCalls).toHaveLength(1));
    caller.abort();

    expect(await sent).toMatchObject({ outcome: "aborted", modelCalls: [] });
  });

  it("throws if the stream of the transport has no measurements", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: false,
      initialContent: testDocument,
      trailingBlock: false,
    });
    const model = new MockLanguageModelV4({ doStream: [textAnswer("Done.")] });
    const transport = new DirectChatTransport({ agent: markdownAgent(model) });
    const evalChat = createEvalChat(editor, transport, markdownTools);

    await expect(evalChat.send("Give it a new title.", noStop)).rejects.toThrow(
      "no measurement of a model call",
    );
  });
});
