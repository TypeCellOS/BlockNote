import type { BlockNoteEditor } from "@blocknote/core";
import { yfragmentToBlocks } from "@blocknote/core/y";
import { updateYDoc } from "@blocknote/xl-ai/text-lens/y";
import type * as Y from "@y/y";

import { blocksForAccept, blocksForReject } from "./areaBlocks.js";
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
  if (type === "accept") {
    // An accept changes the main document.
    if (area.newBlocks.length > 0) {
      // A new block must not have the ID of a block that stays in the
      // main document.
      writeBlocks(editor, fragments, blocksForAccept, area);
    }
    suggestions.applySuggestion(area.from);
    return;
  }
  // A reject changes the suggestion document.
  if (area.removedBlocks.length > 0) {
    // Yjs cannot reject the removal of a block (see `areaBlocks.ts`):
    // the area gets a copy of each removed block, and the accept puts
    // the copies into the main document.
    writeBlocks(editor, fragments, blocksForReject, area);
    suggestions.applySuggestion(area.from);
    return;
  }
  // AGENT-REVIEW (low): This reject changes nothing, and the card stays with
  // no message (the same for the accept and the reject of a new column).
  // Better: no reject action for such an area until it works.
  if (area.removesRow) {
    // REVIEW: a decision to check. Yjs cannot reject the removal of a
    // row of a table: its reject gives the two documents an empty row in
    // the place of the row (`@y/y` 14.0.0-rc.26, measured). Thus this
    // reject changes nothing: the card stays, and "Reject all" gives the
    // row again. The other options: a copy of the row with the lens, as
    // for a removed block (the suggestion document gets the table with
    // the row of the main document again, then Yjs accepts the area;
    // this needs the rows of the two tables in one sequence), or wait
    // for a release of Yjs that can revert a deletion.
    return;
  }
  // FUTURE: a reject of a deletion inserts a copy of the deleted text (new
  // item IDs), until Yjs has deletions that can be reverted.
  suggestions.revertSuggestion(area.from);
}

/**
 * Gives the suggestion document the blocks that `blocksFor` gives for the
 * area (see `areaBlocks.ts`), with the lens.
 */
function writeBlocks(
  editor: BlockNoteEditor<any, any, any>,
  fragments: { main: Y.Node; suggestion: Y.Node },
  blocksFor: typeof blocksForReject,
  area: Area,
): void {
  const document = blocksFor(
    yfragmentToBlocks(editor, fragments.suggestion),
    yfragmentToBlocks(editor, fragments.main),
    area,
  );
  const written = updateYDoc(editor, fragments.suggestion, { document });
  if (written.error !== undefined) {
    throw new Error("The blocks of a decision are not a valid document");
  }
}
