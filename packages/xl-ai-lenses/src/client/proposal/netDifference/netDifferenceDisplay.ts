import type { BlockNoteEditor } from "@blocknote/core";
import type { BlockOperation } from "@blocknote/xl-ai/text-lens";

import {
  isChangeEntry,
  operationsTo,
  reasonsOf,
} from "../../../proposal/index.js";
import type { ReviewArea } from "../../branch.js";
import { lastBlockOfEachArea } from "../areas.js";
import {
  clearDisplay,
  documentWithAcceptedArea,
  proposalWithRejectedArea,
} from "../display.js";
import type { DisplaySession, ReviewDisplay } from "../reviewDisplay.js";
import {
  areasAfterEntry,
  areasFromLog,
  type AreaWithToolCalls,
  toolCallsOf,
} from "./areaToolCalls.js";
import { showProposal } from "./showProposal.js";
import { areasOf } from "./suggestions.js";

/**
 * The net-difference display of the open review of a session: the changes
 * that the editor shows, and their areas, each with its tool calls (see
 * `areasAfterEntry`).
 *
 * A decision on one area uses the display: the display with that area
 * resolved one way and the other areas resolved the other way. An accept
 * writes the result to the document; a reject writes it to the proposal.
 * Then the display shows the changes that are left.
 */
export function netDifferenceDisplay(
  editor: BlockNoteEditor<any, any, any>,
  session: () => DisplaySession,
): ReviewDisplay {
  /** The changes that the display shows now. */
  let shown: BlockOperation[] = [];
  /** The areas that the display shows now. */
  let areas: AreaWithToolCalls[] = [];
  /** The number of entries that the log had at the last display. */
  let displayed = 0;

  const display: ReviewDisplay = {
    hasChanges: () => shown.length > 0,
    areas(): ReviewArea[] {
      // The editor shows the areas (see `show`).
      const lastBlockOf = lastBlockOfEachArea(editor.prosemirrorState.doc);
      return areas.map((area) => ({
        id: area.id,
        reasons: reasonsOf(session().proposal(), toolCallsOf(area)),
        lastBlockId: lastBlockOf(area.id),
      }));
    },
    /** Shows the open changes, and gives their areas their tool calls. */
    show() {
      // The changes are computed on the document without the display: this
      // removes the display of the last state (after a tool call or a
      // reject).
      clearDisplay(editor, session().forkPoint());
      shown = operationsTo(editor, session().document());
      showProposal(editor, shown);

      const proposal = session().proposal();
      const added = proposal.entries.slice(displayed);
      displayed = proposal.entries.length;
      const [entry] = added;
      if (added.length === 1 && isChangeEntry(entry)) {
        // The usual case: one tool call or one decision after the last
        // display.
        areas = areasAfterEntry(areas, areasOf(editor), entry);
      } else {
        // Each other case, for example the first display of a review that
        // the editor did not see from its start.
        areas = areasFromLog(editor, proposal);
      }
    },
    accept(area) {
      const accepted = documentWithAcceptedArea(editor, area);
      session().accept(accepted.document, accepted.copies);
      display.show();
    },
    reject(area) {
      const rejected = proposalWithRejectedArea(editor, area);
      session().reject(rejected.proposal, rejected.copies);
      display.show();
    },
    /** After the end of a review: the display shows no change. */
    reset() {
      shown = [];
      areas = [];
    },
  };
  return display;
}
