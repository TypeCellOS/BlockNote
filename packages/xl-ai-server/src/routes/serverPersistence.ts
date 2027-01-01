import { createOpenAI } from "@ai-sdk/openai";
import {
  aiDocumentFormats,
  injectDocumentStateMessages,
  toolDefinitionsToToolSet,
} from "@blocknote/xl-ai/server";
import {
  convertToModelMessages,
  createIdGenerator,
  isToolUIPart,
  streamText,
  UIMessage,
  UIMessagePart,
  validateUIMessages,
} from "ai";
import { Hono } from "hono";

export const serverPersistenceRoute = new Hono();

// Setup your model
const model = createOpenAI({
  apiKey: process.env.OPENAI_API_KEY,
})("gpt-6-luna");

// Stores chats in memory
// for a more realistic pattern,
// see https://ai-sdk.dev/docs/ai-sdk-ui/chatbot-message-persistence#starting-a-new-chat
const messageStorage = new Map<string, UIMessage<any, any, any>[]>();

// stub, usually would do a database call
async function loadChat(id: string) {
  if (!messageStorage.has(id)) {
    messageStorage.set(id, []);
  }
  return [...messageStorage.get(id)!]; // clone
}

// stub, usually would do a database call
async function saveChat({
  chatId,
  messages,
}: {
  chatId: string;
  messages: UIMessage[];
}): Promise<void> {
  messageStorage.set(chatId, messages);
}

// follows this example:
// https://ai-sdk.dev/docs/ai-sdk-ui/chatbot-message-persistence#sending-only-the-last-message
serverPersistenceRoute.post("/streamText", async (c) => {
  const { id, toolDefinitions, lastToolParts, message } = await c.req.json();

  const tools = toolDefinitionsToToolSet(toolDefinitions);

  // load the previous messages from the server:
  const messages = await loadChat(id);

  const toolParts = (lastToolParts as any[]).filter((part: any) =>
    isToolUIPart(part),
  );

  // get results from tool parts to update the last message
  const lastMessage = messages.at(-1);
  if (lastMessage && toolParts.length > 0) {
    messages[messages.length - 1] = {
      ...lastMessage,
      parts: lastMessage.parts.map((part) => {
        if (isToolUIPart(part)) {
          const matchingToolPart = toolParts.find(
            (toolPart) => toolPart.toolCallId === part.toolCallId,
          );
          if (matchingToolPart) {
            return {
              ...part,
              state: matchingToolPart.state,
              output: matchingToolPart.output,
              errorText: matchingToolPart.errorText,
            } as UIMessagePart<any, any>;
          }
        }
        return part;
      }),
    };
  }

  messages.push(message);

  // validate messages if they contain tools, metadata, or data parts:
  const validatedMessages = await validateUIMessages({
    messages,
    tools: tools as any,
  });

  const result = streamText({
    model,
    instructions: aiDocumentFormats.html.systemPrompt,
    messages: await convertToModelMessages(
      injectDocumentStateMessages(messages),
    ),
    tools,
    toolChoice: "required",
    // Skip reasoning so that edits start streaming sooner
    providerOptions: { openai: { reasoningEffort: "none" } },
  });

  return result.toUIMessageStreamResponse({
    // Generate consistent server-side IDs for persistence:
    generateMessageId: createIdGenerator({
      prefix: "msg",
      size: 16,
    }),
    originalMessages: validatedMessages,
    onEnd: ({ messages }) => {
      void saveChat({ chatId: id, messages });
    },
  });
});
