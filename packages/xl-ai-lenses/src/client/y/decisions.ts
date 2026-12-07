import type { BlockNoteEditor } from "@blocknote/core";

import { areasOf, suggestionsOf } from "./suggestions.js";

/**
 * The decisions of the user in the editor of a review. Each one is a
 * decision of Yjs.
 *
 * @internal
 */
export function createDecisions(editor: BlockNoteEditor<any, any, any>) {
  return {
    /** Accepts or rejects one area (its `id`). */
    onArea(type: "accept" | "reject", area: number): void {
      const range = areasOf(editor.prosemirrorState.doc)[area - 1];
      if (range === undefined) {
        throw new Error(`The editor shows no area ${area}`);
      }
      // Yjs decides the full run of adjacent suggestions around a place,
      // thus the first place of an area decides the area.
      decideArea(editor, type, range.from);
    },
    /** Accepts or rejects each change that the editor shows. */
    onAll(type: "accept" | "reject"): void {
      const suggestions = suggestionsOf(editor);
      if (type === "accept") {
        suggestions.applyAllSuggestions();
      } else {
        suggestions.revertAllSuggestions();
      }
    },
  };
}

/** Makes a decision on one area as a decision of Yjs at `place`. */
function decideArea(
  editor: BlockNoteEditor<any, any, any>,
  type: "accept" | "reject",
  place: number,
): void {
  const suggestions = suggestionsOf(editor);
  if (type === "accept") {
    // An accept changes the main document.
    suggestions.applySuggestion(place);
    return;
  }
  // A reject changes the suggestion document.
  //
  // FUTURE: a reject of a deletion inserts a copy of the deleted text (new
  // item IDs), until Yjs has deletions that can be reverted.
  suggestions.revertSuggestion(place);
}
