import { Chat, useChat } from "@ai-sdk/react";
import type { BlockNoteEditor } from "@blocknote/core";
import "@blocknote/core/fonts/inter.css";
import { BlockNoteView } from "@blocknote/mantine";
import "@blocknote/mantine/style.css";
import {
  useCreateBlockNote,
  useExtension,
  useExtensionState,
} from "@blocknote/react";
import {
  createBaseTarget,
  type markdownToolDefinitions,
  markdownTools,
  runChatToolCall,
  sendMessageWithDocument,
  type ToolTarget,
} from "@blocknote/xl-ai-lenses";
import { DocumentAgentExtension } from "@blocknote/xl-ai-lenses/client";
import {
  DefaultChatTransport,
  type InferUITools,
  lastAssistantMessageIsCompleteWithToolCalls,
  type UIMessage,
} from "ai";
import { type ReactNode, useMemo } from "react";

import { getEnv } from "./getEnv";
import { initialContent } from "./initialContent";
import { PromptField } from "./PromptField";
import "./styles.css";

const BASE_URL =
  getEnv("BLOCKNOTE_AI_SERVER_BASE_URL") || "https://localhost:3000/ai";

/**
 * The mode of the example, from the address. With `?mode=direct`, each
 * change of the agent goes into the document at once. Else the changes are
 * suggestions that the user accepts or rejects.
 */
const DIRECT =
  new URLSearchParams(window.location.search).get("mode") === "direct";

/** A chat message whose tool calls have the types of the markdown tools. */
type AgentMessage = UIMessage<
  unknown,
  never,
  InferUITools<typeof markdownToolDefinitions>
>;

// Each model call of the agent is a request to the chat route of the
// BlockNote AI server. The model, the instructions and the API key are on
// the server.
const transport = new DefaultChatTransport<AgentMessage>({
  api: `${BASE_URL}/v2/document-agent/chat`,
});

/**
 * The chat of the page: a `Chat` object of the AI SDK. The editor runs each
 * tool call of the agent on the target, and the chat sends the next request
 * when each tool call has its output.
 */
function createAgentChat(target: ToolTarget) {
  const chat: Chat<AgentMessage> = new Chat<AgentMessage>({
    transport,
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,
    onToolCall: async ({ toolCall }) => {
      await runChatToolCall(chat, toolCall, { tools: markdownTools, target });
    },
  });
  return chat;
}

export default function App() {
  return DIRECT ? <DirectAgent /> : <ReviewedAgent />;
}

/**
 * The changes of the agent show as suggestions. The editor is read-only
 * from the request until the user accepts or rejects the changes. A new
 * request during the review continues the same changes.
 */
function ReviewedAgent() {
  const editor = useCreateBlockNote({
    initialContent,
    extensions: [DocumentAgentExtension()],
  });
  const agent = useExtension(DocumentAgentExtension, { editor });
  const { status } = useExtensionState(DocumentAgentExtension, { editor });
  const chat = useMemo(() => createAgentChat(agent.target), [agent]);

  return (
    <AgentPage
      editor={editor}
      chat={chat}
      // `agent.send` reads the document for the agent as in the direct mode.
      onSend={(text) => agent.send(chat, { text })}
    >
      {status === "reviewing" && (
        <div className="document-agent-review">
          <button type="button" onClick={() => agent.acceptAll()}>
            Accept all
          </button>
          <button type="button" onClick={() => agent.rejectAll()}>
            Reject all
          </button>
        </div>
      )}
    </AgentPage>
  );
}

/**
 * The target of the tool calls is the document of the editor: each tool
 * call changes the document at once, as one transaction, and one undo
 * reverts it.
 */
function DirectAgent() {
  const editor = useCreateBlockNote({ initialContent });
  const target = useMemo(() => createBaseTarget(editor), [editor]);
  const chat = useMemo(() => createAgentChat(target), [target]);

  async function send(prompt: string) {
    // The editor reads the document for the agent, if the agent does not
    // have the current document: the agent then needs no model call for
    // the read. The read is in the chat after the message of the user.
    // FUTURE: decide if we prefer this pattern (manual call on client),
    // or a pattern where we always send the document to the server,
    // and the server can decide on injecting readDocument calls
    await sendMessageWithDocument(chat, target, { text: prompt });
  }

  return <AgentPage editor={editor} chat={chat} onSend={send} />;
}

/** The editor, the field for a request, and the answer of the agent. */
function AgentPage(props: {
  editor: BlockNoteEditor<any, any, any>;
  chat: Chat<AgentMessage>;
  onSend: (prompt: string) => Promise<void>;
  /** The controls of a review, below the editor. */
  children?: ReactNode;
}) {
  const { messages, status } = useChat({ chat: props.chat });

  // The answer is the text of the last message of the agent.
  const last = messages.at(-1);
  const answer =
    last?.role === "assistant"
      ? last.parts
          .flatMap((part) => (part.type === "text" ? [part.text] : []))
          .join("")
      : "";
  const running = status === "submitted" || status === "streaming";

  return (
    <div className="document-agent">
      <BlockNoteView editor={props.editor} />
      {props.children}
      <PromptField
        enabled={!running}
        onSend={(prompt) => void props.onSend(prompt)}
      />
      <div className="document-agent-status" aria-live="polite">
        {running && "The AI works on the document…"}
        {!running && status === "ready" && answer}
        {/* A fixed text: the message of an error can have internal data. */}
        {status === "error" && "The AI request failed."}
      </div>
    </div>
  );
}
