import type { BlockNoteEditor } from "@blocknote/core";

import { type Area, areasOf, suggestionsOf } from "./suggestions.js";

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
      const shown = areasOf(editor.prosemirrorState.doc)[area - 1];
      if (shown === undefined) {
        throw new Error(`The editor shows no area ${area}`);
      }
      decideArea(editor, type, shown);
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

/**
 * Makes a decision on one area. Yjs decides the full run of adjacent
 * suggestions around a place, thus the first place of an area decides the
 * area.
 */
function decideArea(
  editor: BlockNoteEditor<any, any, any>,
  type: "accept" | "reject",
  area: Area,
): void {
  const suggestions = suggestionsOf(editor);
  if (type === "reject") {
    // FUTURE: Yjs cannot revert a deletion yet (`@y/y` 14.0.0-rc.26): its
    // reject is an undo in the suggestion document, then an accept. The
    // revertible deletions that the Yjs author decided on repair these
    // results for the user (measured):
    // - Removed text comes back as a copy (new item IDs). Two editors that
    //   reject it before the update of the other editor arrives give the
    //   text two times.
    // - A removed block also goes from the main document: the user loses
    //   the block. Yjs shows a change of a block type and the old place of a
    //   moved block as a removed block, thus their reject removes the block
    //   too.
    // - A removed row of a table becomes a row without text in the two
    //   documents.
    // The tests that fail until then have the comment "revertible
    // deletions" (`branch.browser.test.ts`, `yjsDecisions.browser.test.ts`).
    suggestions.revertSuggestion(area.from);
    return;
  }
  // FUTURE: Yjs shows a moved block as a removed block at its old place and
  // a new block with the same ID at its new place: two areas. An accept of
  // the new place while the old place is open gives the main document two
  // blocks with one ID. Today the reject of the old place removes the block
  // (see above). With the revertible deletions, that reject keeps the block,
  // and the main document keeps two blocks with one ID (the test "accepts
  // the new place of a moved block while its old place is open"). A repair
  // then: one area for the two places of a moved block.
  suggestions.applySuggestion(area.from);
}
