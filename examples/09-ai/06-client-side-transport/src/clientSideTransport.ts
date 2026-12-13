import {
  type DocumentAgentDataTypes,
  documentAgentDataSchemas,
  markdownToolkitDefinition,
} from "@blocknote/xl-ai-lenses";
import {
  type ChatTransport,
  convertToModelMessages,
  type LanguageModel,
  safeValidateUIMessages,
  ToolLoopAgent,
  toUIMessageStream,
  type UIMessage,
} from "ai";

/** A message of the chat, with the data parts that the editor adds. */
type AgentMessage = UIMessage<unknown, DocumentAgentDataTypes>;

/**
 * A transport for the `Chat` of the AI SDK that calls the model from the
 * browser, with no chat route on a server. It does the steps of a chat
 * route (see `packages/xl-ai-server/src/routes/v2/regular.ts`): the agent
 * gets the tools and the instructions of the markdown toolkit, and the
 * editor runs the tool calls.
 *
 * The `DirectChatTransport` of the AI SDK has no option for the data parts
 * of a request: with it, the model does not get them.
 */
export function clientSideTransport(
  model: LanguageModel,
): ChatTransport<UIMessage> {
  const agent = new ToolLoopAgent({
    model,
    tools: markdownToolkitDefinition.tools,
    instructions: markdownToolkitDefinition.instructions,
  });
  return {
    async sendMessages({ messages, abortSignal }) {
      const validated = await safeValidateUIMessages<AgentMessage>({
        messages,
        tools: agent.tools,
        dataSchemas: documentAgentDataSchemas,
      });
      if (!validated.success) {
        // The editor makes the messages of the chat: this is a fault.
        throw new Error("The messages of the chat are not valid");
      }
      const prompt = await convertToModelMessages<AgentMessage>(
        validated.data,
        {
          tools: agent.tools,
          convertDataPart: markdownToolkitDefinition.convertDataPart,
          // The chat can have a tool call without its output, for example
          // after a stop.
          ignoreIncompleteToolCalls: true,
        },
      );
      const result = await agent.stream({ prompt, abortSignal });
      return toUIMessageStream({
        stream: result.stream,
        originalMessages: validated.data,
        tools: agent.tools,
      });
    },
    // No stream stays open after a request.
    reconnectToStream: async () => null,
  };
}
