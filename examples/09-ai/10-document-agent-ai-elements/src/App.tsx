import { Chat, useChat } from "@ai-sdk/react";
import { BlockNoteEditor, UnreachableCaseError } from "@blocknote/core";
import {
  filterSuggestionItems,
  ShowSelectionExtension,
} from "@blocknote/core/extensions";
import "@blocknote/core/fonts/inter.css";
import { en } from "@blocknote/core/locales";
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
import "@blocknote/shadcn/style.css";
import {
  type markdownToolDefinitions,
  markdownTools,
  messagesToSend,
  runChatToolCall,
  type ToolTarget,
} from "@blocknote/xl-ai-lenses";
import {
  DocumentAgentExtension,
  MarkedViewDocumentAgentExtension,
  type DocumentAgentDataTypes,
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
  APICallError,
  DefaultChatTransport,
  EmptyResponseBodyError,
  type InferUITools,
  lastAssistantMessageIsCompleteWithToolCalls,
  type UIMessage,
  UIMessageStreamError,
} from "ai";
import { type ReactNode, useEffect, useMemo, useState } from "react";

import {
  AgentChat,
  type ChatRequest,
  isRunning,
  type PromptSelection,
} from "./AgentChat.js";
import {
  openChatOfAddress,
  removeChatFromAddress,
  type SavedChat,
  startNewChat,
} from "./chatStore.js";
import { Button } from "./components/ui/button.js";
import {
  createDocumentSaver,
  loadDocument,
  type StoredDocument,
} from "./documentStore.js";
import { getEnv } from "./getEnv.js";
import { initialContent } from "./initialContent.js";
import { chosenModel, ModelSelect } from "./ModelSelect.js";
import "./styles.css";

const BASE_URL =
  getEnv("BLOCKNOTE_AI_SERVER_BASE_URL") || "https://localhost:3000/ai";

/**
 * The mode of the example, from the address. With `?mode=direct`, each
 * change of the agent goes into the document at once (the option
 * `acceptAtOnce` of the extension). Else the changes are suggestions that
 * the user accepts or rejects. The two modes have the same page.
 */
const DIRECT =
  new URLSearchParams(window.location.search).get("mode") === "direct";

/**
 * The display of the suggestions, from the address. With
 * `?display=marked-view`, the editor shows the marked view (experimental):
 * a suggestion stays from the tool call that made it to a decision. Else
 * the editor shows the net difference of the document and the changes.
 */
const DISPLAY =
  new URLSearchParams(window.location.search).get("display") === "marked-view"
    ? "marked-view"
    : "net-difference";

const AgentExtension =
  DISPLAY === "marked-view"
    ? MarkedViewDocumentAgentExtension
    : DocumentAgentExtension;

/**
 * The document of the example on the server, with its open changes. Each
 * person who opens the example gets it. Each mode has its own document, and
 * the display is in the ID of the review mode too: a review that was kept
 * with one display cannot continue with the other, and the direct mode
 * never opens a review.
 */
const DOCUMENT_ID = DIRECT
  ? "document-agent-example-direct"
  : `document-agent-example-${DISPLAY}`;
const DOCUMENT_URL = `${BASE_URL}/v2/document-agent/documents/${DOCUMENT_ID}`;

/** The chats on the server (see `chatStore.ts`). */
const CHATS_URL = `${BASE_URL}/v2/document-agent/chats`;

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
 * The chat of the page: a `Chat` object of the AI SDK. The editor runs each
 * tool call of the agent on the target, and the chat sends the next request
 * when each tool call has its output.
 *
 * `saved` is the chat that the server has for this user: the chat
 * continues with its ID and its messages.
 */
function createAgentChat(target: ToolTarget, saved: SavedChat<AgentMessage>) {
  const chat: Chat<AgentMessage> = new Chat<AgentMessage>({
    id: saved.id,
    messages: saved.messages,
    transport,
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,
    onToolCall: async ({ toolCall }) => {
      const ran = await runChatToolCall(chat, toolCall, {
        tools: markdownTools,
        target,
      });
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

/**
 * The document agent with the shadcn skin of BlockNote: the AI menu and the
 * review panel of `@blocknote/xl-ai-lenses/react`, and a chat after the
 * patterns of AI Elements (`AgentChat.tsx`).
 */
export default function App() {
  return <DocumentPage />;
}

/** The state of the load of the document and of the chat. */
type DocumentLoad =
  | { status: "loading" }
  | {
      status: "loaded";
      stored: StoredDocument | undefined;
      chat: SavedChat<AgentMessage>;
    }
  | { status: "network-error" };

/**
 * Loads the document with its proposal, and the chat of the address, then
 * shows the page with them. The editor needs the document and the
 * proposal before it is made, and the `Chat` needs its messages. The two
 * loads are apart: the review belongs to the document, and the chat to the
 * user. A different chat in the address changes only the chat.
 */
function DocumentPage() {
  const [load, setLoad] = useState<DocumentLoad>({ status: "loading" });

  useEffect(() => {
    /** False after a newer load started: its result is not for the page. */
    let current = true;
    async function loadPage() {
      const [stored, opened] = await Promise.all([
        loadDocument(DOCUMENT_URL),
        openChatOfAddress<AgentMessage>(CHATS_URL),
      ]);
      if (!current) {
        return;
      }
      if (stored.error !== undefined || opened.error !== undefined) {
        setLoad({ status: "network-error" });
        return;
      }
      setLoad({
        status: "loaded",
        stored: stored.document,
        chat: opened.chat,
      });
    }
    void loadPage();
    return () => {
      current = false;
    };
  }, []);

  // A different chat in the address: "New chat", the back button of the
  // browser, or an address that the user typed. The page shows that chat
  // with the same editor: the document and its open changes stay.
  useEffect(() => {
    /** The number of the newest change of the address: an older load is not for the page. */
    let newest = 0;
    async function showChatOfAddress() {
      newest += 1;
      const change = newest;
      const opened = await openChatOfAddress<AgentMessage>(CHATS_URL);
      if (change !== newest) {
        return;
      }
      if (opened.error !== undefined) {
        setLoad({ status: "network-error" });
        return;
      }
      setLoad((shown) =>
        shown.status === "loaded" ? { ...shown, chat: opened.chat } : shown,
      );
    }
    const onHashChange = () => void showChatOfAddress();
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  switch (load.status) {
    case "loading":
      return <PageNotice role="status">Loading the document…</PageNotice>;
    case "network-error":
      return (
        <PageNotice role="alert">
          The document or the chat did not load: the server does not answer, or
          the browser is offline. Load the page again.
        </PageNotice>
      );
    case "loaded":
      return <DocumentAgent loaded={load.stored} savedChat={load.chat} />;
    default:
      throw new UnreachableCaseError(load);
  }
}

/**
 * Makes the editor of the page, with the document that the server has (see
 * `documentStore.ts`): the saved document is the first content of the
 * editor, and the extension gets the saved proposal as its initial
 * proposal. The extension continues a kept review itself. The page saves
 * the two as one value after each change: an edit of the user after a
 * delay.
 */
function createAgentEditor(loaded: StoredDocument | undefined) {
  /** The newest proposal: the extension gives it to the page after each entry. */
  let proposal = loaded?.proposal;
  const saver = createDocumentSaver(DOCUMENT_URL);

  const editor = BlockNoteEditor.create({
    // The saved document has the IDs of its blocks, and the saved proposal
    // names the blocks by these IDs.
    initialContent: loaded?.document ?? initialContent,
    // The texts of the AI menu and of the review panel.
    dictionary: { ...en, ai: aiEn },
    extensions: [
      AgentExtension({
        initialProposal: proposal,
        // A tool call of the agent waits for this promise: the chat sends
        // the next request of the run after the save of its change (see
        // `DocumentAgent`).
        saveProposal(next) {
          proposal = next;
          return keepDocument();
        },
        acceptAtOnce: DIRECT,
      }),
      AIMenuExtension(),
    ],
  });
  const agent = agentOf(editor);

  /** The save of an edit of the user that waits for the end of the delay. */
  let delayedSave: ReturnType<typeof setTimeout> | undefined;

  /**
   * Saves the document and the proposal as one value, in one write. The
   * promise ends when the save ended.
   */
  async function keepDocument(): Promise<void> {
    // This save has the newest document: the delayed save is not necessary.
    clearTimeout(delayedSave);
    delayedSave = undefined;
    await saver.save({
      // Not `editor.document`: during a review that document has the
      // suggestions of the agent.
      // TODO YED: discuss with Nick
      // What do we want editor.document to be?
      // ideas:
      // - always the mainDocument, and have editor.documentWithSuggestions for the review mode or sth
      // - always the mainDocument, and create a completely new editor for suggestions?
      // - ...
      document: agent.mainDocument(),
      proposal,
    });
  }

  // An edit of the user between two reviews changes only the document. The
  // page saves it after a delay with no new edit: one save for a word, not
  // one for each letter. During a review, the document changes only with an
  // accept, and the page gets the proposal with that accept directly after
  // it: that write has the two.
  editor.onChange(() => {
    if (agent.store.state.status === "idle") {
      clearTimeout(delayedSave);
      // No wait: a save that does not arrive goes with the next save.
      delayedSave = setTimeout(() => void keepDocument(), SAVE_DELAY_MS);
    }
  });

  /**
   * Saves at once an edit of the user that waits for the end of the delay,
   * and a change whose save did not arrive.
   */
  function saveWaitingChange() {
    if (delayedSave !== undefined || saver.hasUnsavedChange()) {
      void keepDocument();
    }
  }

  return { editor, saver, saveWaitingChange };
}

/** The time with no new edit of the user before the page saves the document. */
const SAVE_DELAY_MS = 500;

/** The document agent extension of the editor of the page. */
function agentOf(editor: BlockNoteEditor<any, any, any>) {
  const agent = editor.getExtension(AgentExtension);
  if (agent === undefined) {
    throw new Error("The editor does not have the document agent extension");
  }
  return agent;
}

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
function DocumentAgent(props: {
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
  const [{ editor, saver, saveWaitingChange }] = useState(() =>
    createAgentEditor(props.loaded),
  );
  // The browser can end a hidden page before a waiting change is saved.
  useEffect(() => {
    function onVisibilityChange() {
      if (document.visibilityState === "hidden") {
        saveWaitingChange();
      }
    }
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () =>
      document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [saveWaitingChange]);
  /** True if the last click on "New chat" did not reach the server. */
  const [newChatFailed, setNewChatFailed] = useState(false);
  const agent = useExtension(AgentExtension, { editor });
  const { savedChat } = props;
  const chat = useMemo(
    () => createAgentChat(agent.target, savedChat),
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

  return (
    <AgentPage
      view={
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
      }
      chat={chat}
      // `agent.send` reads the document for the agent, and adds the
      // selection to a request about it.
      onSend={(request) => agent.send(chat, request)}
      selection={{
        kind: selected,
        show: (visible) =>
          shownSelection.showSelection(visible, "documentAgentChat"),
      }}
      // The direct mode has no review: no column for the review panel.
      review={DIRECT ? undefined : <div ref={setReviewElement} />}
    >
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={running}
        onClick={async () => {
          // The page then shows the new chat with the same editor (see
          // `DocumentPage`).
          const started = await startNewChat(CHATS_URL);
          setNewChatFailed(started.error !== undefined);
        }}
      >
        New chat
      </Button>
      {newChatFailed && (
        <p role="alert" className="text-destructive text-sm">
          The new chat did not start: the server does not answer, or the browser
          is offline.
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
    </AgentPage>
  );
}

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

/**
 * The columns of the page: the document on the left and the chat on the
 * right. In the review mode, the review panel is between them, next to the
 * document, as the comments sidebar. The review column has the width of a
 * card of the shadcn skin (300px) and the padding of the review panel
 * (2 x 4px).
 */
const COLUMNS = "grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]";
const COLUMNS_WITH_REVIEW = "grid-cols-[minmax(0,2fr)_308px_minmax(260px,1fr)]";

/** The editor with the controls of the page, and the chat with the agent. */
function AgentPage(props: {
  /** The view of the editor. */
  view: ReactNode;
  chat: Chat<AgentMessage>;
  onSend: (request: ChatRequest) => Promise<void>;
  /** The selection of the editor: a request can be about it. */
  selection: PromptSelection;
  /** The review panel, in a column next to the editor. The direct mode has none. */
  review?: ReactNode;
  /** The controls of the page, above the editor. */
  children: ReactNode;
}) {
  const columns = props.review === undefined ? COLUMNS : COLUMNS_WITH_REVIEW;
  const running = isRunning(useChat({ chat: props.chat }).status);
  // `bn-shadcn`: the playground applies the base styles of Tailwind only in
  // this class. An app with Tailwind applies them to the whole page.
  return (
    <div className={`grid h-screen gap-4 p-4 ${columns}`}>
      <div className="flex min-h-0 flex-col gap-3">
        <div className="bn-shadcn flex flex-wrap items-center gap-2">
          {props.children}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{props.view}</div>
      </div>
      {props.review !== undefined && (
        <div className="min-h-0 overflow-y-auto">{props.review}</div>
      )}
      <div className="bn-shadcn min-h-0">
        <AgentChat
          chat={props.chat}
          onSend={props.onSend}
          selection={props.selection}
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

/** A notice in the place of the page, for example during the load. */
function PageNotice(props: { role: "status" | "alert"; children: ReactNode }) {
  return (
    <div className="bn-shadcn flex h-screen items-center justify-center p-4">
      <div
        role={props.role}
        className="flex max-w-md flex-col items-start gap-3 text-sm"
      >
        {props.children}
      </div>
    </div>
  );
}
