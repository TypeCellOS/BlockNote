import { Chat } from "@ai-sdk/react";
import type { markdownToolDefinitions } from "@blocknote/xl-ai-lenses";
import {
  type DocumentAgentDataTypes,
  messagesToSend,
} from "@blocknote/xl-ai-lenses/client";
import {
  APICallError,
  DefaultChatTransport,
  EmptyResponseBodyError,
  type InferUITools,
  lastAssistantMessageIsCompleteWithToolCalls,
  type UIMessage,
  UIMessageStreamError,
} from "ai";

import type { SavedChat } from "./chatStore.js";
import { BASE_URL } from "./config.js";
import type { DocumentAgent } from "./editor.js";
import { chosenModel } from "./ModelSelect.js";

// The chat of the page with the agent, and the transport of its requests
// to the chat route of the BlockNote AI server.

/**
 * A chat message whose tool calls have the types of the markdown tools, and
 * whose data parts are those that the editor adds to a request (see `send`
 * of the document agent extension).
 */
export type AgentMessage = UIMessage<
  unknown,
  DocumentAgentDataTypes,
  InferUITools<typeof markdownToolDefinitions>
>;

// Each model call of the agent is a request to the chat route of the
// BlockNote AI server. The models, the instructions and the API keys are on
// the server. Each request names the model that the user chose in the
// prompt input of the chat.
const transport = new DefaultChatTransport<AgentMessage>({
  api: `${BASE_URL}/v2/document-agent/chat`,
  body: () => ({ model: chosenModel() }),
  // The server keeps the chat: a request sends only the part of the chat
  // that the server can lack (see `messagesToSend`).
  prepareSendMessagesRequest: ({ id, messages, body }) => ({
    body: { ...body, id, messages: messagesToSend(messages) },
  }),
});

/**
 * The chat of the page: a `Chat` object of the AI SDK. The document agent
 * extension runs each tool call of the agent in the editor
 * (`runToolCall`), and the chat sends the next request when each tool call
 * has its output.
 *
 * `saved` is the chat that the server has for this user: the chat
 * continues with its ID and its messages.
 */
export function createAgentChat(
  agent: Pick<DocumentAgent, "runToolCall">,
  saved: SavedChat<AgentMessage>,
) {
  const chat: Chat<AgentMessage> = new Chat<AgentMessage>({
    id: saved.id,
    messages: saved.messages,
    transport,
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,
    onToolCall: async ({ toolCall }) => {
      const ran = await agent.runToolCall(chat, toolCall);
      if (!ran) {
        // The agent of the server has a tool that this page does not have.
        throw new Error(`The page has no tool "${toolCall.toolName}"`);
      }
    },
    // The AI SDK keeps each error of a request in the chat, and the page
    // shows a failed request as a fixed text. Each other error is a fault
    // in the code, for example in a tool: it goes to the error reporting
    // of the page. `isDisconnect` is the AI SDK's answer for a lost
    // connection.
    onFinish: ({ isError, isDisconnect }) => {
      const error = chat.error;
      const failedRequest =
        isDisconnect || error === undefined || isFailureOfServer(error);
      if (isError && !failedRequest) {
        reportError(error);
      }
    },
  });
  return chat;
}

/**
 * The text that the chat route of the BlockNote AI server gives for an
 * error in its stream: the default of the AI SDK.
 */
const ROUTE_ERROR_TEXT = "An error occurred.";

/**
 * True if the error of the chat is a failure of the server or of the model
 * provider. The AI SDK gives a failed response as one of its own error
 * classes (see "Error Handling Callback" in its docs).
 */
function isFailureOfServer(error: Error): boolean {
  if (
    APICallError.isInstance(error) ||
    EmptyResponseBodyError.isInstance(error) ||
    UIMessageStreamError.isInstance(error)
  ) {
    return true;
  }
  // A failure that the chat route reports in its stream, for example of
  // the model provider: a plain error with the text of the route.
  return error.message === ROUTE_ERROR_TEXT;
}
