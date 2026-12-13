import {
  BlockNoteEditor,
  BlockSchema,
  InlineContentSchema,
  StyleSchema,
  UnreachableCaseError,
} from "@blocknote/core";
import { DefaultReactSuggestionItem } from "@blocknote/react";
import {
  RiArrowGoBackFill,
  RiBallPenLine,
  RiCheckFill,
  RiCheckLine,
  RiEarthLine,
  RiListCheck3,
  RiLoopLeftFill,
  RiMagicLine,
  RiText,
  RiTextWrap,
} from "react-icons/ri";

import { documentAgentOf } from "../../hooks/index.js";
import { getAIDictionary } from "../../i18n/index.js";

/**
 * The status of the AI menu: from the state of the document agent, and
 * from the end of the last request of the menu.
 */
export type AIMenuStatus =
  | "user-input"
  | "thinking"
  | "ai-writing"
  | "error"
  | "user-reviewing"
  | "user-reviewing-error";

/** What an item of the AI menu can do with the menu. */
export type AIMenuActions = {
  /** Puts a start of a request into the field of the menu. */
  setPrompt: (userPrompt: string) => void;
  /** Sends a request about the selection or the place of the cursor. */
  submit: (userPrompt: string) => void;
  /** After a failed request: sends a request to continue it. */
  retry: () => void;
  /** Closes the menu. */
  close: () => void;
};

export type AIMenuSuggestionItem = Omit<
  DefaultReactSuggestionItem,
  "onItemClick"
> & {
  onItemClick: (menu: AIMenuActions) => void;
  key: string;
};

export function getDefaultAIMenuItems(
  editor: BlockNoteEditor<any, any, any>,
  aiResponseStatus: AIMenuStatus,
): AIMenuSuggestionItem[] {
  switch (aiResponseStatus) {
    case "user-input":
      return editor.getSelection()
        ? getDefaultAIMenuItemsWithSelection(editor)
        : getDefaultAIMenuItemsWithoutSelection(editor);
    case "thinking":
    case "ai-writing":
      // During a run, the field has the button "Stop" (see `AIMenu`).
      return [];
    case "user-reviewing":
      return getDefaultAIMenuItemsForReview(editor);
    case "user-reviewing-error":
      // The last request failed after a change: the user decides on the
      // changes that are there, or continues the request.
      return [...getDefaultAIMenuItemsForReview(editor), retryItem(editor)];
    case "error":
      return getDefaultAIMenuItemsForError(editor);
    default:
      throw new UnreachableCaseError(aiResponseStatus);
  }
}

/**
 * Default items we show in the AI Menu when there is no selection active.
 * For example, when the AI menu is triggered via the slash menu
 */
function getDefaultAIMenuItemsWithoutSelection<
  BSchema extends BlockSchema,
  I extends InlineContentSchema,
  S extends StyleSchema,
>(editor: BlockNoteEditor<BSchema, I, S>): AIMenuSuggestionItem[] {
  const dict = getAIDictionary(editor);
  return [
    {
      key: "continue_writing",
      title: dict.ai_default_commands.continue_writing.title,
      aliases: dict.ai_default_commands.continue_writing.aliases,
      icon: <RiBallPenLine size={18} />,
      onItemClick: (menu) => {
        menu.submit(
          "Continue writing at the current cursor position related to the previous text. Add multiple blocks if needed. If the document looks like a template / draft, follow the template. Be extensive if needed.",
        );
      },
      size: "small",
    },

    {
      key: "summarize",
      title: dict.ai_default_commands.summarize.title,
      aliases: dict.ai_default_commands.summarize.aliases,
      icon: <RiTextWrap size={18} />,
      onItemClick: (menu) => {
        // The place goes first: "a summary of the document after the
        // block" can mean a summary of only the part after the block.
        menu.submit(
          "After the block of the cursor, add a short summary of the complete document.",
        );
      },
      size: "small",
    },
    {
      key: "action_items",
      title: dict.ai_default_commands.add_action_items.title,
      aliases: dict.ai_default_commands.add_action_items.aliases,
      icon: <RiListCheck3 size={18} />,
      onItemClick: (menu) => {
        // "The action items of the document" can mean a list that the
        // document has: a model then added nothing to a document without
        // such a list.
        menu.submit(
          "After the block of the cursor, add a checklist of action items: the tasks that follow from the content of the document. Write these tasks yourself. The document does not need to have a list of tasks.",
        );
      },
      size: "small",
    },
    {
      key: "write_anything",
      title: dict.ai_default_commands.write_anything.title,
      aliases: dict.ai_default_commands.write_anything.aliases,
      icon: <RiBallPenLine size={18} />,
      onItemClick: (menu) => {
        menu.setPrompt(
          dict.ai_default_commands.write_anything.prompt_placeholder,
        );
      },
      size: "small",
    },
  ];
}

/**
 * Default items we show in the AI Menu when there is a selection active.
 * For example, when the AI menu is triggered via formatting toolbar (AIToolbarButton)
 */
function getDefaultAIMenuItemsWithSelection<
  BSchema extends BlockSchema,
  I extends InlineContentSchema,
  S extends StyleSchema,
>(editor: BlockNoteEditor<BSchema, I, S>): AIMenuSuggestionItem[] {
  const dict = getAIDictionary(editor);

  return [
    {
      key: "improve_writing",
      title: dict.ai_default_commands.improve_writing.title,
      aliases: dict.ai_default_commands.improve_writing.aliases,
      icon: <RiText size={18} />,
      onItemClick: (menu) => {
        menu.submit(
          "Improve the writing of the selected text. Keep its meaning and its structure.",
        );
      },
      size: "small",
    },
    {
      key: "fix_spelling",
      title: dict.ai_default_commands.fix_spelling.title,
      aliases: dict.ai_default_commands.fix_spelling.aliases,
      icon: <RiCheckLine size={18} />,
      onItemClick: (menu) => {
        menu.submit(
          "Fix the spelling and the grammar of the selected text. Change nothing else.",
        );
      },
      size: "small",
    },
    {
      key: "translate",
      title: dict.ai_default_commands.translate.title,
      aliases: dict.ai_default_commands.translate.aliases,
      icon: <RiEarthLine size={18} />,
      onItemClick: (menu) => {
        menu.setPrompt(dict.ai_default_commands.translate.prompt_placeholder);
      },
      size: "small",
    },
    {
      key: "simplify",
      title: dict.ai_default_commands.simplify.title,
      aliases: dict.ai_default_commands.simplify.aliases,
      icon: <RiMagicLine size={18} />,
      onItemClick: (menu) => {
        menu.submit(
          "Make the selected text simpler and shorter. Keep its meaning.",
        );
      },
      size: "small",
    },
  ];
}

/**
 * Default items we show in the AI Menu when the AI response is done: a
 * decision on each change of the agent. The cards of the review panel have
 * the decisions on one change.
 */
function getDefaultAIMenuItemsForReview<
  BSchema extends BlockSchema,
  I extends InlineContentSchema,
  S extends StyleSchema,
>(editor: BlockNoteEditor<BSchema, I, S>): AIMenuSuggestionItem[] {
  const dict = getAIDictionary(editor);
  const agent = documentAgentOf(editor);

  return [
    {
      key: "accept",
      title: dict.ai_menu.actions.accept.title,
      aliases: dict.ai_menu.actions.accept.aliases,
      icon: <RiCheckFill size={18} />,
      onItemClick: () => {
        // `outdated`: the review changed after the menu showed it. Nothing
        // changed, and the menu shows the new state.
        agent.acceptAll();
      },
      size: "small",
    },
    {
      key: "revert",
      title: dict.ai_menu.actions.revert.title,
      aliases: dict.ai_menu.actions.revert.aliases,
      icon: <RiArrowGoBackFill size={18} />,
      onItemClick: () => {
        agent.rejectAll();
      },
      size: "small",
    },
  ];
}

/**
 * Default items we show in the AI Menu when the request of the menu failed.
 */
function getDefaultAIMenuItemsForError<
  BSchema extends BlockSchema,
  I extends InlineContentSchema,
  S extends StyleSchema,
>(editor: BlockNoteEditor<BSchema, I, S>): AIMenuSuggestionItem[] {
  const dict = getAIDictionary(editor);
  // YED: todo, test this
  return [
    retryItem(editor),
    {
      key: "cancel",
      title: dict.ai_menu.actions.cancel.title,
      aliases: dict.ai_menu.actions.cancel.aliases,
      icon: <RiArrowGoBackFill size={18} />,
      onItemClick: (menu) => {
        menu.close();
      },
      size: "small",
    },
  ];
}

/** The item that continues the last request of the menu, after it failed. */
function retryItem(
  editor: BlockNoteEditor<any, any, any>,
): AIMenuSuggestionItem {
  const dict = getAIDictionary(editor);
  return {
    key: "retry",
    title: dict.ai_menu.actions.retry.title,
    aliases: dict.ai_menu.actions.retry.aliases,
    icon: <RiLoopLeftFill size={18} />,
    onItemClick: (menu) => {
      menu.retry();
    },
    size: "small",
  };
}
