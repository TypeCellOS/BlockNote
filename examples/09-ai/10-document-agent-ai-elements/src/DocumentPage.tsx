import { useChat } from "@ai-sdk/react";
import {
  filterSuggestionItems,
  ShowSelectionExtension,
} from "@blocknote/core/extensions";
import {
  FormattingToolbar,
  FormattingToolbarController,
  getDefaultReactSlashMenuItems,
  getFormattingToolbarItems,
  RenderInPortalElement,
  SuggestionMenuController,
  useEditorSelectionChange,
  useExtension,
} from "@blocknote/react";
import { BlockNoteView } from "@blocknote/shadcn";
import {
  AIMenuController,
  AIToolbarButton,
  getAISlashMenuItems,
  ReviewPanel,
} from "@blocknote/xl-ai-lenses/react";
import { useMemo, useState } from "react";

import { AgentChat, isRunning } from "./AgentChat.js";
import { type AgentMessage, createAgentChat } from "./chat.js";
import {
  removeChatFromAddress,
  type SavedChat,
  startNewChat,
} from "./chatStore.js";
import { Button } from "./components/ui/button.js";
import { AgentExtension, BASE_URL, CHATS_URL, DIRECT } from "./config.js";
import {
  type createDocumentSaver,
  type StoredDocument,
} from "./documentStore.js";
import { createEditor } from "./editor.js";
import { initialContent } from "./initialContent.js";
import { ModelSelect } from "./ModelSelect.js";

// The page of one load: the editor with the document agent, its review
// panel, and the chat with the agent.

/**
 * The editor and the chat of one load. In the review mode, the changes of
 * the agent show as suggestions: the editor is read-only from the first
 * change of the agent until the user decided on each change, and a new
 * request during the review continues the same changes. In the direct mode,
 * each change goes into the document at once. The server has the document
 * with its open changes: a reload of the page keeps them, and each person
 * who opens the example gets them. The server has the chat apart, by its
 * ID, and the address of the page names it: a reload keeps it.
 */
export function DocumentPage(props: {
  /** The document that the server has, or `undefined` if it has none. */
  loaded: StoredDocument | undefined;
  /**
   * The chat of the address, with the messages that the server has. A
   * different chat gives a new `Chat`, with the same editor.
   */
  savedChat: SavedChat<AgentMessage>;
}) {
  // One editor and one saver for the page: the page makes them one time.
  // In development, the strict mode of React makes a second pair that it
  // never shows: that pair saves nothing.
  const [{ editor, saver }] = useState(() => createEditor(props.loaded));
  /** True if the last click on "New chat" did not reach the server. */
  const [newChatFailed, setNewChatFailed] = useState(false);
  const agent = useExtension(AgentExtension, { editor });
  const { savedChat } = props;
  const chat = useMemo(
    () => createAgentChat(agent, savedChat),
    [agent, savedChat],
  );
  const running = isRunning(useChat({ chat }).status);
  /** The element of the page for the review panel, next to the editor. */
  const [reviewElement, setReviewElement] = useState<HTMLElement | null>(null);
  /** What a request about the selection is about: a selected text, or the cursor. */
  const [selected, setSelected] = useState<"text" | "cursor">("cursor");
  useEditorSelectionChange(
    () =>
      setSelected(editor.prosemirrorState.selection.empty ? "cursor" : "text"),
    editor,
  );
  const shownSelection = useExtension(ShowSelectionExtension, { editor });
  // The items of the slash menu: the default items and "Ask AI", which
  // opens the AI menu at the block of the cursor.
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

  // `bn-shadcn`: the playground applies the base styles of Tailwind only in
  // this class. An app with Tailwind applies them to the whole page.
  return (
    <div className={`grid h-screen gap-4 p-4 ${COLUMNS}`}>
      <div className="flex min-h-0 flex-col gap-3">
        <div className="bn-shadcn flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={running}
            onClick={async () => {
              // The page then shows the new chat with the same editor (see
              // `App`).
              const started = await startNewChat(CHATS_URL);
              setNewChatFailed(started.error !== undefined);
            }}
          >
            New chat
          </Button>
          {newChatFailed && (
            <p role="alert" className="text-destructive text-sm">
              The new chat did not start: the server does not answer, or the
              browser is offline.
            </p>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            // Not during a run: the next change of the run saves the document
            // again.
            disabled={running}
            onClick={() => void startAgain(saver)}
          >
            Start again with the first document
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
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
            {/* The menu sends its requests through the chat of the agent:
                the chat shows them too. */}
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
      </div>
      {/* The direct mode has no review: no column for the review panel. */}
      {!DIRECT && (
        <div ref={setReviewElement} className="min-h-0 overflow-y-auto" />
      )}
      <div className="bn-shadcn min-h-0">
        <AgentChat
          chat={chat}
          // `agent.send` reads the document for the agent, and adds the
          // selection to a request about it.
          onSend={(request) => agent.send(chat, request)}
          selection={{
            kind: selected,
            show: (visible) =>
              shownSelection.showSelection(visible, "documentAgentChat"),
          }}
          promptTools={
            <ModelSelect
              url={`${BASE_URL}/v2/document-agent/models`}
              disabled={running}
            />
          }
        />
      </div>
    </div>
  );
}

/**
 * The columns of the page: the document on the left and the chat on the
 * right. In the review mode, the review panel is between them, next to the
 * document, as the comments sidebar. The review column has the width of a
 * card of the shadcn skin (300px) and the padding of the review panel
 * (2 x 4px).
 */
const COLUMNS = DIRECT
  ? "grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]"
  : "grid-cols-[minmax(0,2fr)_308px_minmax(260px,1fr)]";

/**
 * Saves the first document of the example with no proposal, starts a new
 * chat, and loads the page again: no review, and no message. If the save
 * does not arrive, nothing changes.
 */
async function startAgain(saver: ReturnType<typeof createDocumentSaver>) {
  // The last value of this page: a change of the editor during the save
  // must not replace the first document.
  const saved = await saver.saveLast({ document: initialContent });
  if (!saved) {
    return;
  }
  removeChatFromAddress();
  window.location.reload();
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
