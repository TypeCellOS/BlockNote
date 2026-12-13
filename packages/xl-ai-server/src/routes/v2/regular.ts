import { anthropic } from "@ai-sdk/anthropic";
import {
  type DocumentAgentDataTypes,
  documentAgentDataSchemas,
  markdownToolkitDefinition,
} from "@blocknote/xl-ai-lenses/server";
import {
  type Agent,
  convertToModelMessages,
  createUIMessageStreamResponse,
  safeValidateUIMessages,
  ToolLoopAgent,
  type ToolSet,
  toUIMessageStream,
  type UIMessage,
} from "ai";
import { Hono } from "hono";

export const regularRoute = new Hono();

// The smallest chat route of the document agent of `@blocknote/xl-ai-lenses`
// (the examples `01-minimal` and `03-custom-ai-menu-items`). The server has
// the model and its API key. The page keeps the chat: each request has all
// the messages of the chat, and the server keeps nothing.
//
// It is the agent form of the AI SDK, with tools that run in the client:
// https://ai-sdk.dev/docs/ai-sdk-ui/chatbot-tool-usage
// The tools have no `execute`. The editor runs each tool call, and the chat
// of the page sends the next request with the output: each request is one
// model call.

// The agent: a model, with the tools and the instructions of the markdown
// toolkit. Claude Haiku 5.5 is a model of the evals of the package
// (`packages/xl-ai-lenses/src/evals/EXPERIMENTS.md`). Its API key is in
// `ANTHROPIC_API_KEY`.
const agent = new ToolLoopAgent({
  model: anthropic("claude-haiku-5-5"),
  tools: markdownToolkitDefinition.tools,
  instructions: markdownToolkitDefinition.instructions,
});

regularRoute.post("/", async (c) => {
  // `json()` throws a `SyntaxError` for a body that is not JSON.
  const body: unknown = await c.req.json().catch((error: unknown) => {
    if (error instanceof SyntaxError) {
      return undefined;
    }
    throw error;
  });
  if (typeof body !== "object" || body === null || !("messages" in body)) {
    return c.json(
      { error: "The body of the request is not JSON with messages" },
      400,
    );
  }
  return agentResponse(agent, body.messages, c.req.raw.signal);
});

/** A message of the chat, with the data parts that the editor adds. */
type AgentMessage = UIMessage<unknown, DocumentAgentDataTypes>;

/**
 * Gives the messages of a request to the agent, and gives its answer as a
 * stream of UI messages: the steps of a chat route of the document agent
 * (see `markdownToolkitDefinition`). Messages that are not valid are a
 * wrong request: the response is then a 400 with a fixed text, and no
 * model call occurs.
 */
export async function agentResponse<Tools extends ToolSet>(
  agent: Agent<never, Tools>,
  messages: unknown,
  abortSignal: AbortSignal,
): Promise<Response> {
  // 1. The check of the messages against the tools of the agent and the
  //    data parts that the editor adds (the selection, the document).
  const validated = await safeValidateUIMessages<AgentMessage>({
    messages,
    tools: agent.tools,
    dataSchemas: documentAgentDataSchemas,
  });
  if (!validated.success) {
    return Response.json(
      { error: "The messages of the request are not valid" },
      { status: 400 },
    );
  }
  // 2. The messages for the model, with the text of the data parts. 3. A
  //    page that stopped in the middle of a run leaves a tool call without
  //    an output: the model does not get it.
  const prompt = await convertToModelMessages<AgentMessage>(validated.data, {
    tools: agent.tools,
    convertDataPart: markdownToolkitDefinition.convertDataPart,
    ignoreIncompleteToolCalls: true,
  });
  const result = await agent.stream({ prompt, abortSignal });
  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      originalMessages: validated.data,
      tools: agent.tools,
    }),
  });
}
