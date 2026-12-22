import type { BlockNoteEditor } from "@blocknote/core";

import { lensOperations, reasonsOf } from "../../../proposal/index.js";
import type { ReviewArea } from "../../branch.js";
import { lastBlockOfEachArea } from "../areas.js";
import {
  clearProposal,
  documentOf,
  proposalDocumentOf,
  sameDocument,
} from "../display.js";
import type { DisplaySession, ReviewDisplay } from "../reviewDisplay.js";
import { showView } from "./showView.js";
import {
  areasOfView,
  type MarkedView,
  viewAfterDecision,
  viewAfterToolCall,
} from "./view.js";
import { viewFromLog } from "./viewFromLog.js";

/**
 * The marked-view display of the open review of a session: the editor
 * shows the marked view of the review (see `view.ts`), and each area has
 * the tool calls of its suggestions.
 *
 * A decision on one area uses the view: the view with that area applied or
 * reverted. An accept writes the document of that view to the editor; a
 * reject writes its proposal document to the proposal. Then the editor
 * shows that view.
 */
export function markedViewDisplay(
  editor: BlockNoteEditor<any, any, any>,
  session: () => DisplaySession,
): ReviewDisplay {
  /** The view that the editor shows now. `undefined`: no change is open. */
  let view: MarkedView | undefined;
  /** The number of entries that the log had at the last display. */
  let displayed = 0;

  /** Shows a view in the editor: the view of the session with each entry of its log. */
  function set(next: MarkedView | undefined) {
    view = next;
    displayed = session().proposal().entries.length;
    if (next === undefined) {
      clearProposal(editor);
      return;
    }
    // REVIEW: a decision to check. The view is not made from the two
    // documents of the session: each tool call changes it. This check
    // makes a wrong view a defect that throws, and not a wrong display.
    // Its cost for each display, measured: 2 ms on 400 paragraphs, and
    // 19 ms on 4 000 paragraphs (a tool call on the view: 3 ms and 12 ms).
    // The other option is to have the check only in the tests.
    checkView(next, session());
    showView(editor, next.doc);
  }

  /** A decision on one area: the session gets the document of the decision, and the editor shows the view that is left. */
  function decide(area: number, resolution: "apply" | "revert") {
    if (view === undefined) {
      throw new Error("The display shows no change");
    }
    const decided = viewAfterDecision(view, area, resolution);
    if (resolution === "apply") {
      session().accept(documentOf(decided.view.doc), decided.copies);
    } else {
      session().reject(proposalDocumentOf(decided.view.doc), decided.copies);
    }
    set(decided.view);
  }

  return {
    hasChanges: () => view !== undefined && areasOfView(view).length > 0,
    areas(): ReviewArea[] {
      if (view === undefined) {
        return [];
      }
      const lastBlockOf = lastBlockOfEachArea(view.doc);
      return areasOfView(view).map((area) => ({
        id: area.id,
        reasons: reasonsOf(session().proposal(), area.toolCalls),
        lastBlockId: lastBlockOf(area.id),
      }));
    },
    /** Shows the open changes: the view gets each tool call after the last display. */
    show() {
      const proposal = session().proposal();
      const added = proposal.entries.slice(displayed);
      let next = view;
      for (const entry of added) {
        if (next === undefined || entry.type !== "tool-call") {
          // Each other case, for example the first display of a review:
          // the view comes from the log.
          set(viewFromLog(editor, proposal));
          return;
        }
        next = viewAfterToolCall(
          next,
          lensOperations(entry.operations),
          entry.toolCallId,
        );
      }
      set(next ?? viewFromLog(editor, proposal));
    },
    accept: (area) => decide(area, "apply"),
    reject: (area) => decide(area, "revert"),
    /** After the end of a review: the display shows no change. */
    reset() {
      view = undefined;
    },
  };
}

/**
 * Throws if one of the two forms of a view is not the document that the
 * session has: with each suggestion reverted, the document of the app; with
 * each suggestion applied, the proposal document.
 */
function checkView(
  view: MarkedView,
  session: Pick<DisplaySession, "document" | "forkPoint">,
) {
  if (!sameDocument(documentOf(view.doc), session.forkPoint())) {
    throw new Error(
      "The marked view, with each suggestion reverted, is not the document",
    );
  }
  if (!sameDocument(proposalDocumentOf(view.doc), session.document())) {
    throw new Error(
      "The marked view, with each suggestion applied, is not the proposal document",
    );
  }
}
