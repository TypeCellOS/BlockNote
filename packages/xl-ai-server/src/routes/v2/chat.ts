import {
  type DocumentAgentDataTypes,
  documentAgentDataSchemas,
  markdownToolkitDefinition,
} from "@blocknote/xl-ai-lenses/server";
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  generateId,
  safeValidateUIMessages,
  toUIMessageStream,
  type UIMessage,
} from "ai";
import { Hono } from "hono";

import { messagesOfRequest, saveChat } from "./chatPersistence.js";
import { agentForModel } from "./models.js";
import { jsonOf } from "./requestBody.js";

export const chatRoute = new Hono();

/**
 * The chat route of the document agent (`@blocknote/xl-ai-lenses`). It is
 * the agent form of the AI SDK, with tools that run in the client:
 * https://ai-sdk.dev/docs/ai-sdk-ui/chatbot-tool-usage
 *
 * The tools of the agent have no `execute`: the editor runs each tool call,
 * and sends the next request with the outputs in the messages. Thus each
 * request is one model call. The models, the instructions and the API keys
 * are on the server (see `models.ts`). A request names its model and its
 * chat: a chat that the server made (404 `not-found` for a different ID).
 *
 * The editor adds data parts to a message of the user: the selection, and
 * the document if the agent does not have it. The route checks them, and
 * makes the text for the model from them, with the steps of a chat route of
 * the document agent (see `markdownToolkitDefinition` of the package).
 *
 * The route saves the messages of the chat at the end of each response
 * (see `chatPersistence.ts`). A request has only a part of its chat (see
 * `messagesToSend` of the package): the route adds it to the saved messages.
 */
chatRoute.post("/", async (c) => {
  // A client can send a wrong body: the answer is then a 400 with a fixed
  // text, not a fault of the server.
  const request = chatRequestOf(await c.req.text());
  if (request.error !== undefined) {
    return c.json(
      { error: "The body of the request is not JSON with a model and a chat" },
      400,
    );
  }
  const { chatId } = request;
  const agent = agentForModel(request.model);
  if (agent === undefined) {
    return c.json(
      { error: "The request does not name a model of this server" },
      400,
    );
  }
  // The saved chat with the part of the chat that the request has.
  const sent = messagesOfRequest(chatId, request.messages);
  if (sent.error === "not-found") {
    return c.json({ error: "not-found" }, 404);
  }
  if (sent.error !== undefined) {
    return c.json({ error: "The messages of the request are not valid" }, 400);
  }
  // The steps of a chat route of the document agent (see
  // `markdownToolkitDefinition` of the package). First the check of the
  // messages against the tools of the agent and the data parts of the
  // editor.
  const validated = await safeValidateUIMessages<
    UIMessage<unknown, DocumentAgentDataTypes>
  >({
    messages: sent.messages,
    tools: agent.tools,
    dataSchemas: documentAgentDataSchemas,
  });
  if (!validated.success) {
    return c.json({ error: "The messages of the request are not valid" }, 400);
  }
  // Then the messages for the model, with the text of the data parts of the
  // editor. The editor runs the tool calls: a page that stopped or closed in
  // the middle of a run leaves a call without an output, and the AI SDK
  // refuses a request with such a call.
  // AGENT-REVIEW (low, from a review of the night): The AI SDK can accept a
  // message in the check and refuse it in the conversion, for example a file
  // part with `url: "not a URL"`. This call then throws, and the route answers
  // 500, not 400: an expected failure that is not a value. A decision first: a
  // second error value, or a check of the file parts.
  const prompt = await convertToModelMessages<
    UIMessage<unknown, DocumentAgentDataTypes>
  >(validated.data, {
    tools: agent.tools,
    ignoreIncompleteToolCalls: true,
    convertDataPart: markdownToolkitDefinition.convertDataPart,
  });

  // The steps of `createAgentUIStreamResponse` of the AI SDK, with these
  // messages.
  const result = await agent.stream({
    prompt,
    abortSignal: c.req.raw.signal,
  });
  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      originalMessages: validated.data,
      tools: agent.tools,
      // A new message of the agent gets its ID here, not in the page: the
      // saved message and the message of the page have the same ID.
      generateMessageId: generateId,
      // The messages of the request with the response, also after a stop of
      // the client: the response then has what arrived.
      // AGENT-REVIEW (low, from a review of the night): After a failure of the
      // provider, this saves a message of the agent with only `step-start`.
      // The page that sent the request does not have it; a page that loads the
      // chat shows an empty message. A part of the error handling work.
      onEnd: ({ messages: saved }) => saveChat(chatId, saved),
    }),
  });
});

/**
 * The fields of the body of a request: its model, its chat, and the
 * messages that it sends. `not-a-request`: the body is not JSON, or it does
 * not name a model and a chat. A `Chat` of the AI SDK sends its ID with
 * each request (`id`).
 */
function chatRequestOf(
  text: string,
):
  | { error?: undefined; model: string; chatId: string; messages: unknown }
  | { error: "not-a-request" } {
  const json = jsonOf(text);
  if (json.error !== undefined) {
    return { error: "not-a-request" };
  }
  const body = json.value;
  if (
    typeof body !== "object" ||
    body === null ||
    !("model" in body) ||
    typeof body.model !== "string" ||
    !("id" in body) ||
    typeof body.id !== "string"
  ) {
    return { error: "not-a-request" };
  }
  // `messagesOfRequest` examines the messages.
  const messages = "messages" in body ? body.messages : undefined;
  return { model: body.model, chatId: body.id, messages };
}
