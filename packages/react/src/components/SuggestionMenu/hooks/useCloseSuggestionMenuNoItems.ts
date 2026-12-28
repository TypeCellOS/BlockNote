import { SuggestionMenu } from "@blocknote/core/extensions";
import { useEffect, useReducer, useRef } from "react";

import { useBlockNoteContext } from "../../../editor/BlockNoteContext.js";

// Hook which closes the suggestion after a certain number of consecutive
// invalid queries are made. An invalid query is one which returns no items, and
// each invalid query must be longer than the previous one to close the menu
export function useCloseSuggestionMenuNoItems<Item>(
  items: Item[],
  usedQuery: string | undefined,
  closeMenu: () => void,
  invalidQueries = 3,
) {
  const editor = useBlockNoteContext()?.editor;
  const [revision, recheck] = useReducer((n) => n + 1, 0);
  const lastUsefulQueryLength = useRef(0);

  useEffect(() => {
    if (usedQuery === undefined) {
      return;
    }

    // The IME may have committed a different query before React renders it.
    const menu = editor?.getExtension(SuggestionMenu)?.store.state;
    if (menu?.show && menu.query !== usedQuery) {
      return;
    }

    if (items.length > 0) {
      lastUsefulQueryLength.current = usedQuery.length;
      return;
    }
    if (usedQuery.length - lastUsefulQueryLength.current <= invalidQueries) {
      return;
    }

    // The IME can commit the same text without loading new items.
    const dom = editor?.domElement;
    if (dom && editor.prosemirrorView.composing) {
      dom.addEventListener("compositionend", recheck);
      return () => dom.removeEventListener("compositionend", recheck);
    }

    closeMenu();
    return;
  }, [closeMenu, revision, editor, invalidQueries, items.length, usedQuery]);
}
