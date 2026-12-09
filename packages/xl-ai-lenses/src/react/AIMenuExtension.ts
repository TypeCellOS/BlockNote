import {
  createExtension,
  createStore,
  type ListenerValue,
} from "@blocknote/core";
import {
  FormattingToolbarExtension,
  ShowSelectionExtension,
} from "@blocknote/core/extensions";

import type { DocumentAgentState } from "../client/index.js";
import { documentAgentOf } from "./hooks/index.js";

// The part of the `AIExtension` of `@blocknote/xl-ai` that the AI menu
// needs: where the menu is open. The rest of the state of the menu is the
// review (the state of the document agent extension) and the run (the
// status of the chat).

/** The AI menu of an editor: closed, or open at a block. */
export type AIMenuState = "closed" | { blockId: string };

/**
 * The state of the AI menu of an editor (see `AIMenuController`), and the
 * functions that open and close it. `Mod-j` opens it at the selection, or
 * at the block of the cursor.
 *
 * The open menu follows the review of the document agent of the editor
 * (the editor must have a document agent extension). During a review, the
 * menu is below the last change of the agent, so that it does not cover the
 * change, and the editor does not show the selection over the changes (as
 * with the menu of xl-ai). The menu closes when the review ends. After a
 * run with no change, it stays open and shows the answer of the agent.
 */
export const AIMenuExtension = createExtension(({ editor }) => {
  const store = createStore<{ aiMenuState: AIMenuState }>({
    aiMenuState: "closed",
  });
  /** The release of the editing lock of the open menu. */
  let release: (() => void) | undefined;

  function showSelection(show: boolean) {
    editor.getExtension(ShowSelectionExtension)?.showSelection(show, "aiMenu");
  }

  function openAIMenuAtBlock(blockId: string) {
    showSelection(true);
    // The editor is read-only while the menu is open, as with the menu of
    // xl-ai. A lock keeps the lock of a review of the agent.
    release ??= editor.acquireEditingLock();
    store.setState({ aiMenuState: { blockId } });
    // Scrolls to the block when the menu opens.
    const blockElement = editor.domElement?.querySelector(
      `[data-node-type="blockContainer"][data-id="${blockId}"]`,
    );
    blockElement?.scrollIntoView({ block: "center" });
  }

  function openAIMenuAtSelection() {
    const selection = editor.getSelection();
    const block =
      selection?.blocks.at(-1) ?? editor.getTextCursorPosition().block;
    editor.getExtension(FormattingToolbarExtension)?.store.setState(false);
    openAIMenuAtBlock(block.id);
  }

  function moveAIMenuToBlock(blockId: string) {
    const state = store.state.aiMenuState;
    if (state !== "closed" && state.blockId !== blockId) {
      store.setState({ aiMenuState: { blockId } });
    }
  }

  function closeAIMenu() {
    store.setState({ aiMenuState: "closed" });
    showSelection(false);
    release?.();
    release = undefined;
    editor.focus();
  }

  /** A change of the state of the document agent, while the menu is open. */
  function followReview({
    prevVal,
    currentVal,
  }: ListenerValue<DocumentAgentState>) {
    if (store.state.aiMenuState === "closed") {
      return;
    }
    if (prevVal.status === "reviewing" && currentVal.status === "idle") {
      closeAIMenu();
      return;
    }
    if (prevVal.status !== currentVal.status) {
      showSelection(currentVal.status === "idle");
    }
    if (currentVal.status !== "idle") {
      // The areas are in the sequence of the document: the last block of
      // the last area is the last block with a change.
      const lastArea = currentVal.areas.at(-1);
      if (lastArea !== undefined) {
        moveAIMenuToBlock(lastArea.lastBlockId);
      }
    }
  }

  return {
    key: "aiMenu",
    store,
    mount() {
      // The editor calls the returned function when it unmounts.
      return documentAgentOf(editor).store.subscribe(followReview);
    },
    /** Opens the menu at a block. */
    openAIMenuAtBlock,
    /** Opens the menu below the selected blocks, or at the block of the cursor. */
    openAIMenuAtSelection,
    /** Moves an open menu below a different block. */
    moveAIMenuToBlock,
    /** Closes the menu, and gives the focus to the editor. */
    closeAIMenu,
    keyboardShortcuts: {
      "Mod-j": () => {
        if (!editor.isEditable) {
          return false;
        }
        openAIMenuAtSelection();
        return true;
      },
    },
  } as const;
});
