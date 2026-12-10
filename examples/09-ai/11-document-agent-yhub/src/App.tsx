import { Chat } from "@ai-sdk/react";
import { filterSuggestionItems } from "@blocknote/core/extensions";
import "@blocknote/core/fonts/inter.css";
import { en } from "@blocknote/core/locales";
import { withCollaboration } from "@blocknote/core/y";
import { BlockNoteView } from "@blocknote/mantine";
import "@blocknote/mantine/style.css";
import {
  FormattingToolbar,
  FormattingToolbarController,
  getDefaultReactSlashMenuItems,
  getFormattingToolbarItems,
  RenderInPortalElement,
  SuggestionMenuController,
  useCreateBlockNote,
  useExtension,
} from "@blocknote/react";
import {
  type markdownToolDefinitions,
  markdownToolkitImplementation,
} from "@blocknote/xl-ai-lenses";
import type {
  DocumentAgent,
  DocumentAgentDataTypes,
} from "@blocknote/xl-ai-lenses/client";
import { en as aiEn } from "@blocknote/xl-ai-lenses/locales";
import {
  AIMenuController,
  AIMenuExtension,
  AIToolbarButton,
  getAISlashMenuItems,
  ReviewPanel,
} from "@blocknote/xl-ai-lenses/react";
import "@blocknote/xl-ai-lenses/style.css";
import {
  agentSuggestionClassName,
  YjsDocumentAgentExtension,
} from "@blocknote/xl-ai-lenses/y";
import {
  DefaultChatTransport,
  type InferUITools,
  lastAssistantMessageIsCompleteWithToolCalls,
  type UIMessage,
} from "ai";
import { useEffect, useMemo, useState } from "react";

import { getEnv } from "./getEnv.js";
import { initialContent } from "./initialContent.js";
import "./styles.css";
import { openYhubDocuments, type YhubDocuments } from "./yhub.js";

const BASE_URL =
  getEnv("BLOCKNOTE_AI_SERVER_BASE_URL") || "https://localhost:3000/ai";

/** The YHub API of the documents. The AI server must use the same YHub. */
const YHUB_URL: string | undefined = getEnv("BLOCKNOTE_YHUB_URL");

/** The user of this tab: a new one for each load of the page. */
const userNumber = crypto.randomUUID().slice(0, 8);
const user = {
  id: `user-${userNumber}`,
  name: `User ${userNumber.slice(0, 4)}`,
  color: "#2a7ab0",
};

/**
 * The document of the page: from the address (`?doc=`), or a new one. Open
 * the address in a second tab for the same document.
 */
function documentIdOfPage(): string {
  const params = new URLSearchParams(window.location.search);
  // AGENT-REVIEW (low): The page does not check `?doc=` (the route does): the
  // URL parser removes `..`, thus `?doc=../other-org/x` opens a document of a
  // different organization. No new right with the dev authentication of YHub.
  const id = params.get("doc");
  if (id !== null) {
    return id;
  }
  const created = `doc-${crypto.randomUUID()}`;
  params.set("doc", created);
  window.history.replaceState(null, "", `?${params}`);
  return created;
}

/**
 * A chat message whose tool calls have the types of the markdown tools, and
 * whose data parts are those that the editor adds to a request (see `send`
 * of the document agent extension).
 */
type AgentMessage = UIMessage<
  unknown,
  DocumentAgentDataTypes,
  InferUITools<typeof markdownToolDefinitions>
>;

// Each model call of the agent is a request to the chat route of the
// BlockNote AI server, with the model Claude Haiku 5.5 of the server.
const transport = new DefaultChatTransport<AgentMessage>({
  api: `${BASE_URL}/v2/document-agent/chat`,
  body: { model: "anthropic/claude-haiku-5-5" },
});

/**
 * The chat of the page: the document agent extension runs each tool call of
 * the agent in the editor (`runToolCall`), and the chat sends the next
 * request when each tool call has its output. The chat route keeps the chat
 * by the ID that the server gave it (`chatId`); the page shows only the
 * messages of this load.
 */
function createAgentChat(
  agent: Pick<DocumentAgent, "runToolCall">,
  chatId: string,
) {
  const chat: Chat<AgentMessage> = new Chat<AgentMessage>({
    id: chatId,
    transport,
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,
    onToolCall: async ({ toolCall }) => {
      const ran = await agent.runToolCall(chat, toolCall);
      if (!ran) {
        // The agent of the server has a tool that this page does not have.
        throw new Error(`The page has no tool "${toolCall.toolName}"`);
      }
    },
  });
  return chat;
}

/**
 * A new chat of the chat route, with an ID of the server (the route refuses
 * a chat that it did not make), or `network-error` if the request did not
 * arrive. Throws for an answer that the page does not expect.
 */
async function createChat(): Promise<
  { error?: undefined; id: string } | { error: "network-error" }
> {
  let response: Response;
  try {
    response = await fetch(`${BASE_URL}/v2/document-agent/chats`, {
      method: "POST",
    });
  } catch (error) {
    // `fetch` rejects with a `TypeError` when the request does not arrive.
    if (error instanceof TypeError) {
      return { error: "network-error" };
    }
    throw error;
  }
  if (response.status !== 201) {
    throw new Error(`The chat was not made: status ${response.status}`);
  }
  const { id } = (await response.json()) as { id: string };
  return { id };
}

/** The documents of the page in YHub, and the ID of its chat. */
type Opened = { documents: YhubDocuments; chatId: string };

/**
 * The document agent on a document of Yjs 14 in YHub: the changes of the
 * agent are suggestions in a branch of the document, with the agent as
 * their author and with their reasons.
 */
export default function App() {
  const [opened, setOpened] = useState<Opened | "loading" | "failed">(
    "loading",
  );

  useEffect(() => {
    if (YHUB_URL === undefined) {
      return;
    }
    let current = true;
    let documents: YhubDocuments | undefined;
    async function open(yhubUrl: string) {
      const [result, chat] = await Promise.all([
        openYhubDocuments({
          yhubUrl,
          serverUrl: BASE_URL,
          documentId: documentIdOfPage(),
          userId: user.id,
          initialContent,
        }),
        createChat(),
      ]);
      if (result.error !== undefined || chat.error !== undefined) {
        if (result.error === undefined) {
          result.documents.destroy();
        }
        if (current) {
          setOpened("failed");
        }
        return;
      }
      if (!current) {
        result.documents.destroy();
        return;
      }
      documents = result.documents;
      setOpened({ documents: result.documents, chatId: chat.id });
    }
    void open(YHUB_URL);
    return () => {
      current = false;
      documents?.destroy();
    };
  }, []);

  if (YHUB_URL === undefined) {
    return (
      <p role="alert" className="document-agent-yhub-message">
        Set the address of a YHub API in the environment variable
        VITE_BLOCKNOTE_YHUB_URL (see the README of the example).
      </p>
    );
  }
  if (opened === "loading") {
    return (
      <p className="document-agent-yhub-message">
        The documents load from YHub…
      </p>
    );
  }
  if (opened === "failed") {
    return (
      <p role="alert" className="document-agent-yhub-message">
        The documents or the chat did not load. Make sure that YHub runs at{" "}
        {YHUB_URL}, and the BlockNote AI server at {BASE_URL}.
      </p>
    );
  }
  return <DocumentPage {...opened} />;
}

/** The editor on the documents of YHub, with the AI menu and the review panel. */
function DocumentPage(props: Opened) {
  const { documents, chatId } = props;
  const editor = useCreateBlockNote(
    withCollaboration({
      // The texts of the AI menu and of the review panel.
      dictionary: { ...en, ai: aiEn },
      extensions: [
        YjsDocumentAgentExtension({
          // The implementation of the toolkit: the part that the editor
          // runs. The chat route gives the model the definition of the same
          // toolkit (`markdownToolkitDefinition`).
          toolkit: markdownToolkitImplementation,
          fragment: documents.fragment,
          suggestionDoc: documents.suggestionDoc,
          agentChanges: documents.agentChanges,
        }),
        AIMenuExtension(),
      ],
      collaboration: {
        fragment: documents.fragment,
        suggestionDoc: documents.suggestionDoc,
        renderer: documents.renderer,
        provider: documents.provider,
        user,
        getAttributionMarkClassName: agentSuggestionClassName,
      },
    }),
  );
  const agent = useExtension(YjsDocumentAgentExtension, { editor });
  // The review that the suggestion document kept (for example before a
  // reload, or of a different tab) continues by itself when the editor
  // mounts: the extension asks the branch for it.
  const chat = useMemo(() => createAgentChat(agent, chatId), [agent, chatId]);
  /** The element of the page for the review panel, next to the editor. */
  const [reviewElement, setReviewElement] = useState<HTMLElement | null>(null);
  // The items of the slash menu: the default items and "Ask AI".
  const getSlashItems = useMemo(
    () => async (query: string) =>
      filterSuggestionItems(
        [
          ...getDefaultReactSlashMenuItems(editor),
          ...getAISlashMenuItems(editor),
        ],
        query,
      ),
    [editor],
  );

  return (
    <div className="document-agent-yhub">
      <div className="document-agent-yhub-editor">
        <BlockNoteView
          editor={editor}
          formattingToolbar={false}
          slashMenu={false}
        >
          <FormattingToolbarController
            formattingToolbar={FormattingToolbarWithAI}
          />
          <SuggestionMenuController
            triggerCharacter="/"
            getItems={getSlashItems}
          />
          <AIMenuController chat={chat} />
          {/* The review panel needs the context of the editor: it is in the
              view, and `RenderInPortalElement` shows it in its column. */}
          {reviewElement && (
            <RenderInPortalElement target={reviewElement}>
              <ReviewPanel />
            </RenderInPortalElement>
          )}
        </BlockNoteView>
      </div>
      <div ref={setReviewElement} className="document-agent-yhub-review" />
    </div>
  );
}

/** The formatting toolbar with the button that opens the AI menu. */
function FormattingToolbarWithAI() {
  return (
    <FormattingToolbar>
      {...getFormattingToolbarItems()}
      <AIToolbarButton key="ai" />
    </FormattingToolbar>
  );
}
