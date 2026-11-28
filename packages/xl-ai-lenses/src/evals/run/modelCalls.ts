import type { TextStreamPart, ToolSet, UIMessage } from "ai";
import * as z from "zod/mini";

// The measurements of the model calls of a chat, for the evals.
//
// The AI SDK measures each model call in the place that calls the model (a
// chat route). `modelCallMetadata` puts these measurements into the metadata
// of the message of the agent, and `modelCallsOf` reads them from the
// messages of the chat. Thus the messages of a chat are the full record of
// a run: no second channel has the measurements.
//
// This file has no BlockNote code: a chat route loads it.

/** The measurements of one model call that the model answered. */
const modelCall = z.object({
  /** The ID of the model that answered, as the provider gives it. */
  model: z.string(),
  /** From the start of the model call to the end of the answer. */
  responseMs: z.number(),
  /** From the start of the model call to the first output of the model. */
  firstOutputMs: z.optional(z.number()),
  /**
   * Why the answer ended, as the AI SDK names it: `stop`, `tool-calls`, or
   * `length` for an answer that the limit of the output tokens cut off.
   */
  finishReason: z.string(),
  inputTokens: z.number(),
  outputTokens: z.number(),
  /** The part of `inputTokens` that the provider read from its prompt cache. */
  cachedInputTokens: z.number(),
  /** The part of `inputTokens` that the provider wrote to its prompt cache. */
  cacheWriteTokens: z.number(),
  /**
   * The cost of the model call in US dollars, if its response has it. The
   * gateway of the evals gives it.
   */
  costUsd: z.optional(z.number()),
  /**
   * The number of attempts at the upstream provider, if the gateway gives
   * it. More than one is a retry or a fallback inside the gateway: the time
   * of the model call then has the attempts that failed.
   */
  providerAttempts: z.optional(z.number()),
});

/**
 * The metadata of a message of the agent: its model calls, by the ID of
 * the response of the model. One message can have many model calls, each
 * from a different response of the chat route, and the chat merges the
 * metadata of each response into the metadata of the message. A record
 * keeps each model call in that merge; a list keeps only the last one.
 */
const metadata = z.object({ modelCalls: z.record(z.string(), modelCall) });

/**
 * The measurements of one model call (see the schema `modelCall`).
 */
export type ModelCall = z.infer<typeof modelCall>;

/**
 * Gives the measurements of a model call as metadata of the message of the
 * agent. It is the option `messageMetadata` of a UI message stream of the
 * AI SDK:
 *
 * ```ts
 * createAgentUIStreamResponse({ agent, uiMessages, messageMetadata: modelCallMetadata });
 * ```
 */
export function modelCallMetadata({
  part,
}: {
  part: TextStreamPart<ToolSet>;
}): z.infer<typeof metadata> | undefined {
  // The AI SDK gives the measurements at the end of each model call.
  if (part.type !== "finish-step") {
    return undefined;
  }
  // A model call that the provider ended with an error has no answer and
  // no token counts. The error is in the stream, and it fails the request.
  if (part.finishReason === "error") {
    return undefined;
  }
  const { performance, response, usage } = part;
  return {
    modelCalls: {
      [response.id]: {
        model: response.modelId,
        responseMs: performance.responseTimeMs,
        firstOutputMs: performance.timeToFirstOutputMs,
        finishReason: part.finishReason,
        inputTokens: tokenCount(usage.inputTokens, "input"),
        outputTokens: tokenCount(usage.outputTokens, "output"),
        // No count is zero here: not each model has a prompt cache.
        cachedInputTokens: usage.inputTokenDetails.cacheReadTokens ?? 0,
        cacheWriteTokens: usage.inputTokenDetails.cacheWriteTokens ?? 0,
        ...gatewayMeasurements(part.providerMetadata?.gateway),
      },
    },
  };
}

/**
 * The model calls of the messages, in order. The messages are from a chat
 * whose route has `modelCallMetadata`.
 */
export function modelCallsOf(messages: readonly UIMessage[]): ModelCall[] {
  return messages.flatMap((message) => {
    // No model made a message of the user or a read of the editor.
    if (message.metadata === undefined) {
      return [];
    }
    return Object.values(z.parse(metadata, message.metadata).modelCalls);
  });
}

/**
 * What the Vercel AI Gateway tells about a model call in the metadata of
 * its response: the cost as a text in US dollars, and its routing. Nothing
 * for a response that did not come through the gateway.
 */
function gatewayMeasurements(
  gateway: Record<string, unknown> | undefined,
): Pick<ModelCall, "costUsd" | "providerAttempts"> {
  if (gateway === undefined) {
    return {};
  }
  const { cost, routing } = gateway;
  let attempts: unknown;
  if (
    typeof routing === "object" &&
    routing !== null &&
    "totalProviderAttemptCount" in routing
  ) {
    attempts = routing.totalProviderAttemptCount;
  }
  return {
    costUsd: typeof cost === "string" ? Number(cost) : undefined,
    providerAttempts: typeof attempts === "number" ? attempts : undefined,
  };
}

/**
 * A token count of a model call. An eval must not count an unknown number
 * of tokens as zero: a cost of zero looks like a result.
 */
function tokenCount(count: number | undefined, name: string): number {
  if (count === undefined) {
    throw new Error(`The model gave no count of its ${name} tokens.`);
  }
  return count;
}
