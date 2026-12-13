import { type Chat, useChat } from "@ai-sdk/react";
import { BlockNoteEditor, UnreachableCaseError } from "@blocknote/core";
import {
  useBlockNoteEditor,
  useComponentsContext,
  useExtension,
} from "@blocknote/react";
import { type ChatStatus, isToolUIPart, type UIMessage } from "ai";
import { useCallback, useMemo, useState } from "react";
import { RiSparkling2Fill, RiStopFill } from "react-icons/ri";

import type {
  DocumentAgentChat,
  DocumentAgentState,
} from "../../../client/index.js";
import { isDocumentChange } from "../../../definitions/index.js";
import { AIMenuExtension } from "../../AIMenuExtension.js";
import { useAIDictionary, useDocumentAgent } from "../../hooks/index.js";
import { PromptSuggestionMenu } from "./PromptSuggestionMenu.js";
import {
  AIMenuActions,
  AIMenuStatus,
  AIMenuSuggestionItem,
  getDefaultAIMenuItems,
} from "./getDefaultAIMenuItems.js";

export type AIMenuProps<Message extends UIMessage = UIMessage> = {
  /** The chat of the agent (see `send` of the document agent extension). */
  chat: Chat<Message> & DocumentAgentChat<Message>;
  items?: (
    editor: BlockNoteEditor<any, any, any>,
    aiResponseStatus: AIMenuStatus,
  ) => AIMenuSuggestionItem[];
  onManualPromptSubmit?: (userPrompt: string) => void;
  /**
   * The text that the menu shows after a failed request. It gets the error
   * of the chat: an app knows what its chat route sends for a failure.
   * Without this function, or if it gives `undefined`, the menu shows a
   * fixed text. The menu itself never shows the message of an error.
   */
  errorText?: (error: Error) => string | undefined;
};

export function AIMenu<Message extends UIMessage>(props: AIMenuProps<Message>) {
  const editor = useBlockNoteEditor();
  const dict = useAIDictionary();
  const menu = useExtension(AIMenuExtension);
  const {
    status: aiResponseStatus,
    error,
    answer,
    prompt,
    setPrompt,
    submit,
    retry,
    stop,
  } = useAIMenu(props.chat);

  const { items: externalItems } = props;
  // note, technically there might be a bug with this useMemo when quickly changing the selection and opening the menu
  // would not call getDefaultAIMenuItems with the correct selection, because the component is reused and the memo not retriggered
  // practically this should not happen (you can test it by using a high transition duration in useUIElementPositioning)
  const items = useMemo(() => {
    let items: AIMenuSuggestionItem[] = [];
    if (externalItems) {
      items = externalItems(editor, aiResponseStatus);
    } else {
      items = getDefaultAIMenuItems(editor, aiResponseStatus);
    }
    const actions: AIMenuActions = {
      setPrompt,
      submit,
      retry,
      close: () => menu.closeAIMenu(),
    };

    // map from AI items to React Items required by PromptSuggestionMenu
    return items.map((item) => {
      return {
        ...item,
        onItemClick: () => {
          item.onItemClick(actions);
        },
      };
    });
  }, [externalItems, aiResponseStatus, editor, setPrompt, submit, retry, menu]);

  const { errorText } = props;
  const placeholder = useMemo(() => {
    if (error !== undefined) {
      // Also during a review: a run can fail after a change.
      return errorText?.(error) ?? dict.ai_menu.status.error;
    }
    if (aiResponseStatus === "thinking") {
      return dict.ai_menu.status.thinking;
    } else if (aiResponseStatus === "ai-writing") {
      return dict.ai_menu.status.editing;
    }

    return dict.ai_menu.input_placeholder;
  }, [aiResponseStatus, dict, error, errorText]);

  return (
    <PromptSuggestionMenu
      onManualPromptSubmit={props.onManualPromptSubmit || submit}
      items={items}
      answer={answer}
      promptText={prompt}
      onPromptTextChange={setPrompt}
      placeholder={placeholder}
      // Not disabled during a run (the menu of xl-ai is): the focus stays
      // in the field, and Tab goes from the field to the button "Stop".
      disabled={false}
      icon={<LeftSection status={aiResponseStatus} />}
      //
      rightSection={
        <RightSection
          status={aiResponseStatus}
          failed={error !== undefined}
          onStop={stop}
        />
      }
    />
  );
}

/**
 * The request of "Retry": a new message, as a user who types "continue".
 * The chat keeps what arrived before the failure (also the tool calls of
 * the agent with their results), thus the agent continues from there, and
 * the first request is in the chat one time.
 */
const RETRY_PROMPT = "The last request stopped before its end. Continue it.";

/**
 * True while the chat has a run: from the request until the last answer of
 * the model.
 *
 * @internal
 */
export function isRunning(chatStatus: ChatStatus): boolean {
  // The chat is `ready` between two model calls of a run only for some
  // microtasks: no paint and no click comes in that time.
  return chatStatus === "submitted" || chatStatus === "streaming";
}

/**
 * The status of the menu (see `AIMenuStatus`). While the agent works, the
 * menu shows the run, also during a review.
 */
// YED: is it good/needed to have this mix of documentagent state and aimenu state?
function statusOf(
  state: DocumentAgentState,
  request: { running: boolean; writesChange: boolean; failed: boolean },
): AIMenuStatus {
  if (request.running) {
    // YED: this is a bug, I never see "writing"?
    // The agent edits while the model writes a change (see
    // `writesChange`). Not from the first change on: a change comes only
    // at the end of its tool call, thus near the end of the run. A text
    // answer (for example an explanation) or a read is no edit.
    return request.writesChange ? "ai-writing" : "thinking";
  }
  switch (state.status) {
    case "reviewing":
      return request.failed ? "user-reviewing-error" : "user-reviewing";
    case "idle":
      return request.failed ? "error" : "user-input";
    default:
      throw new UnreachableCaseError(state);
  }
}

/**
 * The model of the AI menu: its status, the answer of the agent, the text
 * of the field, and what the menu can do. Each request of the menu is
 * about the selection or the place of the cursor, through the chat of the
 * agent.
 *
 * - `error`: the error of the chat, if the last request of the menu
 *   failed. Also during a review: a run can fail after a change.
 * - `answer`: after a request of the menu that changed nothing, the answer
 *   of the agent.
 * - `submit`: sends a request, and clears the field. It does nothing during
 *   a run (the agent takes one request at a time) or for an empty text.
 * - `retry`: after a failed request, sends a request to continue it.
 */
function useAIMenu<Message extends UIMessage>(
  chat: Chat<Message> & DocumentAgentChat<Message>,
) {
  const editor = useBlockNoteEditor();
  const { agent, state } = useDocumentAgent(editor);
  const {
    messages,
    status: chatStatus,
    error: chatError,
    stop,
  } = useChat({ chat });
  const [prompt, setPrompt] = useState("");
  /** True after the first request of this menu: the answer and a failure are then of the menu. */
  const [sent, setSent] = useState(false);
  const running = isRunning(chatStatus);

  const submit = useCallback(
    (userPrompt: string) => {
      if (running || userPrompt.trim() === "") {
        return;
      }
      setSent(true);
      setPrompt("");
      // A throw of `send` is a fault of the page: it goes on to the console.
      void agent.send(chat, { text: userPrompt, useSelection: true });
    },
    [agent, chat, running],
  );

  const retry = useCallback(() => submit(RETRY_PROMPT), [submit]);

  // The AI request of the last request of the menu failed.
  const error = sent && chatStatus === "error" ? chatError : undefined;
  const status = statusOf(state, {
    running,
    writesChange: writesChange(messages),
    failed: error !== undefined,
  });
  return {
    status,
    error,
    answer: sent && status === "user-input" ? lastAnswer(messages) : undefined,
    prompt,
    setPrompt,
    submit,
    retry,
    stop: () => void stop(),
  };
}

/**
 * True while the model writes a change of the document: the last part of
 * the chat is a call of a tool with the mark `CHANGES_DOCUMENT`, and the
 * call has no output yet. Not a text, a reasoning, or a call of a tool
 * without the mark (for example a read or a web search).
 */
function writesChange(messages: readonly UIMessage[]): boolean {
  const part = messages.at(-1)?.parts.at(-1);
  return (
    part !== undefined &&
    isToolUIPart(part) &&
    isDocumentChange(part) &&
    (part.state === "input-streaming" || part.state === "input-available")
  );
}

/** The text of the last message of the agent, if the chat ends with one that has a text. */
function lastAnswer(messages: readonly UIMessage[]): string | undefined {
  const last = messages.at(-1);
  if (last?.role !== "assistant") {
    return undefined;
  }
  const text = last.parts
    .flatMap((part) => (part.type === "text" ? [part.text] : []))
    .join("");
  return text === "" ? undefined : text;
}

function isRun(status: AIMenuStatus): boolean {
  return status === "thinking" || status === "ai-writing";
}

/** The left section of the field: during a run a loader next to the status, else the icon of the AI. */
function LeftSection(props: { status: AIMenuStatus }) {
  const Components = useComponentsContext()!;

  if (isRun(props.status)) {
    return (
      <Components.SuggestionMenu.Loader
        className={"bn-suggestion-menu-loader bn-combobox-icon"}
      />
    );
  }
  return (
    <div className="bn-combobox-icon">
      <RiSparkling2Fill />
    </div>
  );
}

/** The right section of the field: the button "Stop" during a run, an icon after a failed request. */
function RightSection(props: {
  status: AIMenuStatus;
  failed: boolean;
  onStop: () => void;
}) {
  const dict = useAIDictionary();

  if (isRun(props.status)) {
    return (
      <button
        type={"button"}
        className={"bn-combobox-right-section bn-combobox-stop"}
        aria-label={dict.ai_menu.actions.stop.title}
        title={dict.ai_menu.actions.stop.title}
        onClick={props.onStop}
      >
        <RiStopFill size={16} />
      </button>
    );
  } else if (props.failed) {
    return (
      <div className={"bn-combobox-right-section bn-combobox-error"}>
        {/* Taken from Google Material Icons */}
        {/* YED: use an icon for this? lucide? */}
        {/* https://fonts.google.com/icons?selected=Material+Symbols+Rounded:error:FILL@0;wght@400;GRAD@0;opsz@24&icon.query=error&icon.size=24&icon.color=%23e8eaed&icon.set=Material+Symbols&icon.style=Rounded&icon.platform=web */}
        <svg
          xmlns="http://www.w3.org/2000/svg"
          height="1em"
          viewBox="0 -960 960 960"
          width="1em"
          fill="currentColor"
        >
          <path d="M480-280q17 0 28.5-11.5T520-320q0-17-11.5-28.5T480-360q-17 0-28.5 11.5T440-320q0 17 11.5 28.5T480-280Zm0-160q17 0 28.5-11.5T520-480v-160q0-17-11.5-28.5T480-680q-17 0-28.5 11.5T440-640v160q0 17 11.5 28.5T480-440Zm0 360q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480q0 83-31.5 156T763-197q-54 54-127 85.5T480-80Zm0-80q134 0 227-93t93-227q0-134-93-227t-227-93q-134 0-227 93t-93 227q0 134 93 227t227 93Zm0-320Z" />
        </svg>
      </div>
    );
  }

  return null;
}
