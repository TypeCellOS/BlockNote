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
  SuggestionMenuController,
  getDefaultReactSlashMenuItems,
  getFormattingToolbarItems,
  useCreateBlockNote,
  useExtension,
} from "@blocknote/react";
import { markdownToolkitImplementation } from "@blocknote/xl-ai-lenses";
import {
  type DocumentAgent,
  DocumentAgentExtension,
} from "@blocknote/xl-ai-lenses/client";
import { en as aiEn } from "@blocknote/xl-ai-lenses/locales";
import {
  AIMenu,
  AIMenuController,
  AIMenuExtension,
  type AIMenuProps,
  type AIMenuStatus,
  AIToolbarButton,
  getAISlashMenuItems,
  getDefaultAIMenuItems,
} from "@blocknote/xl-ai-lenses/react";
import "@blocknote/xl-ai-lenses/style.css";
import {
  DefaultChatTransport,
  lastAssistantMessageIsCompleteWithToolCalls,
  type UIMessage,
} from "ai";
import { useState } from "react";

import { addRelatedTopics, makeInformal } from "./customAIMenuItems.js";
import { getEnv } from "./getEnv.js";

const BASE_URL =
  getEnv("BLOCKNOTE_AI_SERVER_BASE_URL") || "https://localhost:3000/ai";

// The chat with the agent: a `Chat` of the AI SDK. The editor runs each tool
// call of the agent, and the chat sends the next request when each tool call
// has its output.
function createChat(agent: DocumentAgent) {
  const chat: Chat<UIMessage> = new Chat({
    transport: new DefaultChatTransport({
      // URL to your backend API, see example source in
      // `packages/xl-ai-server/src/routes/v2/regular.ts`
      api: `${BASE_URL}/v2/document-agent/regular`,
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

function CustomAIMenu(props: AIMenuProps) {
  return (
    <AIMenu
      {...props}
      items={(
        editor: BlockNoteEditor<any, any, any>,
        aiResponseStatus: AIMenuStatus,
      ) => {
        if (aiResponseStatus === "user-input") {
          // Returns different items based on whether the AI Menu was
          // opened via the Formatting Toolbar or the Slash Menu.
          if (editor.getSelection()) {
            return [
              // Gets the default AI Menu items
              ...getDefaultAIMenuItems(editor, aiResponseStatus),
              // Adds our custom item to make the text more casual.
              // Only appears when the AI Menu is opened via the
              // Formatting Toolbar.
              makeInformal(),
            ];
          } else {
            return [
              // Gets the default AI Menu items
              ...getDefaultAIMenuItems(editor, aiResponseStatus),
              // Adds our custom item to find related topics. Only
              // appears when the AI Menu is opened via the Slash
              // Menu.
              addRelatedTopics(),
            ];
          }
        }
        // for other states, return the default items
        return getDefaultAIMenuItems(editor, aiResponseStatus);
      }}
    />
  );
}

// Formatting toolbar with the `AIToolbarButton` added
function FormattingToolbarWithAI() {
  return (
    <FormattingToolbar>
      {...getFormattingToolbarItems()}
      <AIToolbarButton />
    </FormattingToolbar>
  );
}

// Slash menu items with the AI option added
function getSlashMenuItemsWithAI(editor: BlockNoteEditor<any, any, any>) {
  return [
    ...getDefaultReactSlashMenuItems(editor),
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
  const [chat] = useState(() => createChat(agent));

  // Renders the editor instance using a React component.
  return (
    <div>
      <BlockNoteView
        editor={editor}
        formattingToolbar={false}
        slashMenu={false}
        style={{ paddingBottom: "300px" }}
      >
        {/* Creates a new AIMenu with the default items,
        as well as our custom ones. */}
        <AIMenuController chat={chat} aiMenu={CustomAIMenu} />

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
