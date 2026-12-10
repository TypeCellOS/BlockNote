import type { Chat } from "@ai-sdk/react";
import type { BlockNoteEditor, PartialBlock } from "@blocknote/core";
import { filterSuggestionItems } from "@blocknote/core/extensions";
import { en } from "@blocknote/core/locales";
import {
  FormattingToolbar,
  FormattingToolbarController,
  getDefaultReactSlashMenuItems,
  SuggestionMenuController,
} from "@blocknote/react";
import { MockLanguageModelV4 } from "ai/test";
import type { FC } from "react";

import type { SetupEditor } from "../../../tests/src/commands/browser/setupEditor.js";
import {
  AIMenuController,
  AIMenuExtension,
  type AIMenuProps,
  AIToolbarButton,
  getAISlashMenuItems,
  ReviewPanel,
} from "./react/index.js";
import { locales } from "./react/i18n/index.js";
import { testDocument } from "./testUtil.js";
import {
  type AgentMessage,
  appChat,
  textAnswer,
  transportOf,
} from "./testUtilChat.js";
import { DocumentAgentExtension } from "./testUtilDisplay.js";
import { edit } from "./testUtilReview.js";
import {
  markdownToolImplementations,
  markdownToolkitImplementation,
} from "./markdown/index.js";

// Helpers for the tests of the UI of the document agent in a React app:
// the AI menu in the view of an editor, with the button of the formatting
// toolbar and the item of the slash menu that open it. The agent has a mock
// model, and the editor has the document agent extension with the display
// of the test run (see `testUtilDisplay.ts`).

/** The answers of the mock model: a list, or a function for each call. */
export type ModelAnswers = NonNullable<
  ConstructorParameters<typeof MockLanguageModelV4>[0]
>["doStream"];

/**
 * The editor options of the UI of the document agent: the dictionary with
 * the texts of the AI menu, the document agent extension with the display
 * of the test run, and the AI menu extension.
 */
export function aiEditorOptions() {
  return {
    dictionary: { ...en, ai: locales.en },
    extensions: [
      DocumentAgentExtension({ toolkit: markdownToolkitImplementation }),
      AIMenuExtension(),
    ],
  };
}

/** The view props of the tests: only the UI of the document agent. */
export const viewProps = {
  formattingToolbar: false,
  linkToolbar: false,
  sideMenu: false,
  slashMenu: false,
  emojiPicker: false,
  filePanel: false,
  tableHandles: false,
};

/**
 * An editor with the AI menu, the button of the formatting toolbar and the
 * item of the slash menu, and the chat of its agent. `aiMenu` is the menu
 * component of an app, in the place of `AIMenu`.
 */
export async function setupMenu(
  setupEditor: SetupEditor,
  doStream: ModelAnswers,
  initialContent: PartialBlock[] = testDocument,
  aiMenu?: FC<AIMenuProps<AgentMessage>>,
) {
  const model = new MockLanguageModelV4({ doStream });
  // One chat for each editor, as an app has it.
  const chats = new WeakMap<object, Chat<AgentMessage>>();
  function chatOf(editor: BlockNoteEditor<any, any, any>) {
    const chat =
      chats.get(editor) ??
      appChat(agentOf(editor).target, transportOf(model), {
        tools: markdownToolImplementations,
      });
    chats.set(editor, chat);
    return chat;
  }
  const { editor } = await setupEditor({
    initialContent,
    trailingBlock: false,
    ...aiEditorOptions(),
    props: viewProps,
    children: ({ editor }: { editor: BlockNoteEditor<any, any, any> }) => (
      <>
        <AIMenuController chat={chatOf(editor)} aiMenu={aiMenu} />
        <FormattingToolbarController
          formattingToolbar={() => (
            <FormattingToolbar>
              <AIToolbarButton />
            </FormattingToolbar>
          )}
        />
        <SuggestionMenuController
          triggerCharacter="/"
          getItems={async (query: string) =>
            filterSuggestionItems(
              [
                ...getDefaultReactSlashMenuItems(editor),
                ...getAISlashMenuItems(editor),
              ],
              query,
            )
          }
        />
      </>
    ),
  });
  return {
    editor,
    model,
    agent: agentOf(editor),
    menu: aiMenuOf(editor),
    chat: chatOf(editor),
  };
}

/**
 * An editor with the review panel, and the chat of its agent. The panel is
 * the only UI of the view: a test starts a review with `review`.
 */
export async function setupReviewPanel(
  setupEditor: SetupEditor,
  doStream: ModelAnswers,
  initialContent: PartialBlock[] = testDocument,
) {
  const model = new MockLanguageModelV4({ doStream });
  const { editor } = await setupEditor({
    initialContent,
    trailingBlock: false,
    ...aiEditorOptions(),
    props: viewProps,
    children: <ReviewPanel />,
  });
  const agent = agentOf(editor);
  const chat = appChat(agent.target, transportOf(model), {
    tools: markdownToolImplementations,
  });
  /** Sends a request: its run makes the changes that the panel reviews. */
  async function review(text = "Change the document.") {
    await agent.send(chat, { text });
  }
  return { editor, model, agent, chat, review };
}

/** Two changes, each with its reason: the title (area 1) and the second paragraph (area 2). */
export function twoChanges() {
  return [
    edit("Title", "New title", "A clearer title."),
    edit("Second paragraph.", "Second text.", "A shorter text."),
    textAnswer("Done."),
  ];
}

/** The text of the elements of the editor that the area mark marks. */
export function markedTexts(editor: BlockNoteEditor<any, any, any>): string {
  return [
    ...(editor.domElement?.querySelectorAll(".bn-document-agent-marked-area") ??
      []),
  ]
    .map((element) => element.textContent)
    .join("");
}

/** The AI menu extension of an editor of the tests. */
export function aiMenuOf(editor: BlockNoteEditor<any, any, any>) {
  const menu = editor.getExtension(AIMenuExtension);
  if (menu === undefined) {
    throw new Error("The editor has no AIMenuExtension");
  }
  return menu;
}

function agentOf(editor: BlockNoteEditor<any, any, any>) {
  const agent = editor.getExtension(DocumentAgentExtension);
  if (agent === undefined) {
    throw new Error("The editor has no document agent extension");
  }
  return agent;
}

/** The texts of the dictionary of the AI menu, in English. */
export const aiTexts = locales.en;

/** A model that changes the second paragraph, and then answers. */
export function oneChange() {
  return [
    edit("Second paragraph.", "Second text.", "A shorter text."),
    textAnswer("Done."),
  ];
}

/**
 * A model that changes the second paragraph, then waits in its next call
 * until the chat stops the run.
 */
export function changeThenWait(): MockLanguageModelV4["doStream"] {
  let calls = 0;
  return async ({ abortSignal }) => {
    calls += 1;
    if (calls === 1) {
      return edit("Second paragraph.", "Second text.", "A shorter text.");
    }
    return new Promise((_resolve, reject) => {
      abortSignal?.addEventListener("abort", () => reject(abortSignal.reason));
    });
  };
}

/** The text that the editor shows as its selection while it does not have the focus (see `ShowSelectionExtension`). */
export function shownSelection(editor: BlockNoteEditor<any, any, any>): string {
  return [
    ...(editor.domElement?.querySelectorAll("[data-show-selection]") ?? []),
  ]
    .map((element) => element.textContent)
    .join("");
}
