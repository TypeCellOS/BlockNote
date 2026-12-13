import { createGroq } from "@ai-sdk/groq";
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
import { fetchViaProxy } from "@blocknote/xl-ai/server";
import { markdownToolkitImplementation } from "@blocknote/xl-ai-lenses";
import {
  type DocumentAgent,
  DocumentAgentExtension,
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
  lastAssistantMessageIsCompleteWithToolCalls,
  type UIMessage,
} from "ai";
import { useState } from "react";

import { clientSideTransport } from "./clientSideTransport.js";
import { getEnv } from "./getEnv.js";

const BASE_URL =
  getEnv("BLOCKNOTE_AI_SERVER_BASE_URL") || "https://localhost:3000/ai";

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

// We define the model directly in our app using the Vercel AI SDK. The
// evals of `@blocknote/xl-ai-lenses` measured this model on Groq.
const model = createGroq({
  // We supply a custom fetch function so that requests are routed through our proxy server
  // (see `packages/xl-ai-server/src/routes/proxy.ts`)
  // this is needed to hide the API key of our LLM provider from the client,
  // and to prevent CORS issues
  fetch: fetchViaProxy(
    (url) => `${BASE_URL}/proxy?provider=groq&url=${encodeURIComponent(url)}`,
  ),
  apiKey: "fake-api-key", // the API key is not used as it's actually added in the proxy server
})("openai/gpt-oss-120b");

// The chat with the agent: a `Chat` of the AI SDK. The transport calls the
// model from the browser (see `clientSideTransport.ts`), and the editor runs
// each tool call of the agent.
function createChat(agent: DocumentAgent) {
  const chat: Chat<UIMessage> = new Chat({
    transport: clientSideTransport(model),
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,
    onToolCall: async ({ toolCall }) => {
      const ran = await agent.runToolCall(chat, toolCall);
      if (!ran) {
        // The agent has a tool that the editor does not have.
        throw new Error(`The editor has no tool "${toolCall.toolName}"`);
      }
    },
  });
  return chat;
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
  const [chat] = useState(() => createChat(agent));

  // Renders the editor instance using a React component.
  return (
    <div>
      <BlockNoteView
        editor={editor}
        // We're disabling some default UI elements
        formattingToolbar={false}
        slashMenu={false}
      >
        {/* Add the AI Command menu to the editor */}
        <AIMenuController chat={chat} />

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
