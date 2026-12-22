import type { UIMessage } from "ai";
import { describe, expect } from "vite-plus/test";

import { type ModelCall, modelCallsOf } from "./modelCalls.js";

// `modelCallsOf` on messages that a test makes. The tests of the eval chat
// (`evalChat.browser.test.ts`) cover `modelCallMetadata`, with the stream
// of the AI SDK.

/** A model call with `inputTokens` tokens of input. */
function modelCall(inputTokens: number): ModelCall {
  return {
    model: "a-model",
    responseMs: 100,
    firstOutputMs: 10,
    finishReason: "stop",
    inputTokens,
    outputTokens: 5,
    cachedInputTokens: 0,
    cacheWriteTokens: 0,
  };
}

/** A message with this metadata. */
function message(role: UIMessage["role"], metadata?: unknown): UIMessage {
  return { id: "a-message", role, parts: [], metadata };
}

describe("modelCallsOf", () => {
  it("gives the model calls of each message in order, and none for a message without metadata", () => {
    const messages = [
      message("user"),
      message("assistant", {
        modelCalls: { "response-1": modelCall(1), "response-2": modelCall(2) },
      }),
      message("user"),
      message("assistant", { modelCalls: { "response-3": modelCall(3) } }),
    ];

    expect(modelCallsOf(messages)).toEqual([
      modelCall(1),
      modelCall(2),
      modelCall(3),
    ]);
  });

  it("throws for metadata of a different form", () => {
    const messages = [message("assistant", { totalTokens: 15 })];

    expect(() => modelCallsOf(messages)).toThrow();
  });
});
