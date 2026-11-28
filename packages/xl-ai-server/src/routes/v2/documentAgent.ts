import { createAnthropic } from "@ai-sdk/anthropic";
import { markdownToolkit } from "@blocknote/xl-ai-lenses/route";
import { createAgentUIStreamResponse, ToolLoopAgent } from "ai";
import { Hono } from "hono";

export const documentAgentRoute = new Hono();

/**
 * The chat route of the document agent (`@blocknote/xl-ai-lenses`). It is
 * the agent form of the AI SDK, with tools that run in the client:
 * https://ai-sdk.dev/docs/ai-sdk-ui/chatbot-tool-usage
 *
 * The tools of the agent have no `execute`: the editor runs each tool call,
 * and sends the next request with the outputs in the messages. Thus each
 * request is one model call, and the route keeps no state. The model, the
 * instructions and the API key are here.
 */

// Setup your model
const model = createAnthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
})("claude-haiku-5-5");

// The agent: your model, with the tools and the instructions of the
// markdown toolkit. A write of the full document needs sufficient output
// tokens for the document.
const agent = new ToolLoopAgent({
  model,
  ...markdownToolkit,
  maxOutputTokens: 16000,
});

documentAgentRoute.post("/chat", async (c) => {
  const { messages } = await c.req.json();

  // The AI SDK examines the messages against the tools of the agent, and
  // gives the model the text of each tool for an output.
  return createAgentUIStreamResponse({
    agent,
    uiMessages: messages,
    abortSignal: c.req.raw.signal,
  });
});
