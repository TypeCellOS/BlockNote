import type { BlockNoteEditor } from "@blocknote/core";
import { yfragmentToBlocks } from "@blocknote/core/y";
import { updateYDoc } from "@blocknote/xl-ai/text-lens/y";
import type * as Y from "@y/y";

import { blocksForAccept } from "./areaBlocks.js";
import { type Area, areasOf, suggestionsOf } from "./suggestions.js";

/**
 * The decisions of the user in the editor of a review. Each one is a
 * decision of Yjs. `fragments` are the fragments of the two documents.
 *
 * @internal
 */
export function createDecisions(
  editor: BlockNoteEditor<any, any, any>,
  fragments: { main: Y.Node; suggestion: Y.Node },
) {
  return {
    /** Accepts or rejects one area (its `id`). */
    onArea(type: "accept" | "reject", area: number): void {
      const shown = areasOf(editor.prosemirrorState.doc)[area - 1];
      if (shown === undefined) {
        throw new Error(`The editor shows no area ${area}`);
      }
      decideArea(editor, fragments, type, shown);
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
  fragments: { main: Y.Node; suggestion: Y.Node },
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
  if (area.newBlocks.length > 0) {
    // A new block must not have the ID of a block that stays in the main
    // document (see `blocksForAccept`).
    const document = blocksForAccept(
      yfragmentToBlocks(editor, fragments.suggestion),
      yfragmentToBlocks(editor, fragments.main),
      area,
    );
    const written = updateYDoc(editor, fragments.suggestion, { document });
    if (written.error !== undefined) {
      throw new Error("The blocks of a decision are not a valid document");
    }
  }
  suggestions.applySuggestion(area.from);
}
