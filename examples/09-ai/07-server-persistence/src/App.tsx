import { Chat } from "@ai-sdk/react";
import { BlockNoteEditor } from "@blocknote/core";
import { filterSuggestionItems } from "@blocknote/core/extensions";
import "@blocknote/core/fonts/inter.css";
import { en } from "@blocknote/core/locales";
import { BlockNoteView } from "@blocknote/mantine";
import "@blocknote/mantine/style.css";
import {
  FormattingToolbar,
  FormattingToolbarController,
  getDefaultReactSlashMenuItems,
  getFormattingToolbarItems,
  SuggestionMenuController,
  useCreateBlockNote,
  useExtension,
} from "@blocknote/react";
import { markdownToolkitImplementation } from "@blocknote/xl-ai-lenses";
import {
  type DocumentAgent,
  DocumentAgentExtension,
  messagesToSend,
} from "@blocknote/xl-ai-lenses/client";
import { en as aiEn } from "@blocknote/xl-ai-lenses/locales";
import {
  AIMenuController,
  AIMenuExtension,
  AIToolbarButton,
  getAISlashMenuItems,
} from "@blocknote/xl-ai-lenses/react";
import "@blocknote/xl-ai-lenses/style.css";
import {
  DefaultChatTransport,
  lastAssistantMessageIsCompleteWithToolCalls,
  type UIMessage,
} from "ai";
import { useEffect, useState } from "react";

import { getEnv } from "./getEnv.js";

const BASE_URL =
  getEnv("BLOCKNOTE_AI_SERVER_BASE_URL") || "https://localhost:3000/ai";

// The chats that the server keeps
// (see packages/xl-ai-server/src/routes/v2/chatPersistence.ts)
const CHATS_URL = `${BASE_URL}/v2/document-agent/chats`;

/**
 * The ID of a new chat that the server keeps, or why the server did not
 * make it: `network-error` if the request did not arrive, or the error
 * status of the answer.
 */
async function createServerChat(): Promise<
  { error?: undefined; id: string } | { error: string }
> {
  let response: Response;
  try {
    response = await fetch(CHATS_URL, { method: "POST" });
  } catch (error) {
    // `fetch` rejects with a `TypeError` when the request does not arrive.
    if (error instanceof TypeError) {
      return { error: "network-error" };
    }
    throw error;
  }
  if (!response.ok) {
    return { error: `status ${response.status}` };
  }
  const body: unknown = await response.json();
  if (
    typeof body !== "object" ||
    body === null ||
    !("id" in body) ||
    typeof body.id !== "string"
  ) {
    throw new Error("The server did not give the ID of the new chat");
  }
  return { id: body.id };
}

// The chat with the agent: a `Chat` of the AI SDK, with the ID of the chat
// on the server. Similar to
// https://ai-sdk.dev/docs/ai-sdk-ui/chatbot-message-persistence#sending-only-the-last-message,
// a request sends only the part of the chat that the server can lack.
function createChat(agent: DocumentAgent, id: string) {
  const chat: Chat<UIMessage> = new Chat({
    id,
    transport: new DefaultChatTransport({
      // (see packages/xl-ai-server/src/routes/v2/chat.ts)
      api: `${BASE_URL}/v2/document-agent/chat`,
      // The chat route has no default model: each request names its model.
      body: { model: "anthropic/claude-haiku-5-5" },
      prepareSendMessagesRequest: ({ id, messages, body }) => ({
        // The server adds these messages to the messages of the chat that
        // it keeps. It replaces a message that it has with the same ID, for
        // example a message with the outputs of the tool calls that the
        // editor ran.
        body: { ...body, id, messages: messagesToSend(messages) },
      }),
    }),
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,
    onToolCall: async ({ toolCall }) => {
      const ran = await agent.runToolCall(chat, toolCall);
      if (!ran) {
        // The agent of the server has a tool that the editor does not have.
        throw new Error(`The editor has no tool "${toolCall.toolName}"`);
      }
    },
  });
  return chat;
}

/** The chat of the page: the server makes its ID. */
type PageChat =
  | { state: "loading" }
  | { state: "ready"; chat: Chat<UIMessage> }
  | { state: "failed"; error: string };

// Formatting toolbar with the `AIToolbarButton` added
function FormattingToolbarWithAI() {
  return (
    <FormattingToolbar>
      {...getFormattingToolbarItems()}
      {/* Add the AI button */}
      <AIToolbarButton />
    </FormattingToolbar>
  );
}

// Slash menu items with the AI option added
function getSlashMenuItemsWithAI(editor: BlockNoteEditor<any, any, any>) {
  return [
    ...getDefaultReactSlashMenuItems(editor),
    // add the default AI slash menu items, or define your own
    ...getAISlashMenuItems(editor),
  ];
}

export default function App() {
  // Creates a new editor instance.
  const editor = useCreateBlockNote({
    dictionary: {
      ...en,
      ai: aiEn, // add default translations for the AI extensions
    },
    // Register the AI extensions: the document agent, with the markdown
    // toolkit (the tools that the editor runs), and the AI menu.
    extensions: [
      DocumentAgentExtension({ toolkit: markdownToolkitImplementation }),
      AIMenuExtension(),
    ],
    // We set some initial content for demo purposes
    initialContent: [
      {
        type: "heading",
        props: {
          level: 1,
        },
        content: "Open source software",
      },
      {
        type: "paragraph",
        content:
          "Open source software refers to computer programs whose source code is made available to the public, allowing anyone to view, modify, and distribute the code. This model stands in contrast to proprietary software, where the source code is kept secret and only the original creators have the right to make changes. Open projects are developed collaboratively, often by communities of developers from around the world, and are typically distributed under licenses that promote sharing and openness.",
      },
      {
        type: "paragraph",
        content:
          "One of the primary benefits of open source is the promotion of digital autonomy. By providing access to the source code, these programs empower users to control their own technology, customize software to fit their needs, and avoid vendor lock-in. This level of transparency also allows for greater security, as anyone can inspect the code for vulnerabilities or malicious elements. As a result, users are not solely dependent on a single company for updates, bug fixes, or continued support.",
      },
      {
        type: "paragraph",
        content:
          "Additionally, open development fosters innovation and collaboration. Developers can build upon existing projects, share improvements, and learn from each other, accelerating the pace of technological advancement. The open nature of these projects often leads to higher quality software, as bugs are identified and fixed more quickly by a diverse group of contributors. Furthermore, using open source can reduce costs for individuals, businesses, and governments, as it is often available for free and can be tailored to specific requirements without expensive licensing fees.",
      },
    ],
  });

  // One chat for the editor. The AI menu sends its requests through it.
  const agent = useExtension(DocumentAgentExtension, { editor });
  const [pageChat, setPageChat] = useState<PageChat>({ state: "loading" });
  useEffect(() => {
    let current = true;
    void createServerChat().then((result) => {
      // A second render (for example in strict mode) makes its own chat.
      if (!current) {
        return;
      }
      if (result.error !== undefined) {
        setPageChat({ state: "failed", error: result.error });
        return;
      }
      setPageChat({ state: "ready", chat: createChat(agent, result.id) });
    });
    return () => {
      current = false;
    };
  }, [agent]);

  // Renders the editor instance using a React component.
  return (
    <div>
      {pageChat.state === "failed" && (
        <p>The server did not make a chat ({pageChat.error}).</p>
      )}
      <BlockNoteView
        editor={editor}
        // We're disabling some default UI elements
        formattingToolbar={false}
        slashMenu={false}
      >
        {/* Add the AI Command menu to the editor, when the page has its chat */}
        {pageChat.state === "ready" && (
          <AIMenuController chat={pageChat.chat} />
        )}

        {/* We disabled the default formatting toolbar with `formattingToolbar=false`
        and replace it for one with an "AI button" (defined below).
        (See "Formatting Toolbar" in docs)
        */}
        <FormattingToolbarController
          formattingToolbar={FormattingToolbarWithAI}
        />

        {/* We disabled the default SlashMenu with `slashMenu=false`
        and replace it for one with an AI option (defined below).
        (See "Suggestion Menus" in docs)
        */}
        <SuggestionMenuController
          triggerCharacter="/"
          getItems={async (query) =>
            filterSuggestionItems(getSlashMenuItemsWithAI(editor), query)
          }
        />
      </BlockNoteView>
    </div>
  );
}
