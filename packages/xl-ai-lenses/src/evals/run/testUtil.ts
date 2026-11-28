import { type Agent, DirectChatTransport, type ToolSet } from "ai";

import { modelCallMetadata } from "./modelCalls.js";

// For the tests of a run of the evals, with the mock model in the place of
// a real model (see `testUtilChat.ts`).

/**
 * The transport of an eval, without a network: the agent, with the
 * measurements of its model calls in its stream. The backend of the evals
 * gives the same stream (`backend.ts`).
 */
export function measuredTransport<Tools extends ToolSet>(
  agent: Agent<never, Tools>,
) {
  return new DirectChatTransport({
    agent,
    messageMetadata: modelCallMetadata,
  });
}

/** The signal of a caller that does not stop the request. */
export const noStop = new AbortController().signal;
