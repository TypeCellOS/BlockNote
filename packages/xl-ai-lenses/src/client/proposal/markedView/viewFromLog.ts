import { type BlockNoteEditor, UnreachableCaseError } from "@blocknote/core";

import {
  type ChangeEntry,
  documentsOfOpenReview,
  lensOperations,
  type Proposal,
} from "../../../proposal/index.js";
import { documentOf, proposalDocumentOf, sameDocument } from "../display.js";
import {
  areasOfView,
  type MarkedView,
  viewAfterDecision,
  viewAfterToolCall,
  viewWithoutChanges,
} from "./view.js";

/**
 * The view of the open review of a proposal, from its log: for a review
 * that the editor did not see from its start (after a reload of the page,
 * or a review that a run without an editor made).
 * `undefined` if the review has no change. `editor` gives only its schema.
 *
 * @internal
 */
export function viewFromLog(
  editor: BlockNoteEditor<any, any, any>,
  proposal: Proposal,
): MarkedView | undefined {
  let view: MarkedView | undefined;
  for (const moment of documentsOfOpenReview(editor.schema, proposal)) {
    const { entry, forkPoint, proposalDocument } = moment;
    // The first entry of a review is a tool call, and a tool call does not
    // change the fork point: here it is the document at the start. The
    // schema of the editor of the app has the suggestion marks.
    view ??= viewWithoutChanges(
      editor.pmSchema.nodeFromJSON(forkPoint.prosemirrorState.doc.toJSON()),
    );
    switch (entry.type) {
      case "tool-call":
        view = viewAfterToolCall(
          view,
          lensOperations(entry.operations),
          entry.toolCallId,
        );
        break;
      case "accept":
        view = viewAfterLoggedDecision(view, entry, forkPoint.document);
        break;
      case "reject":
        view = viewAfterLoggedDecision(view, entry, proposalDocument.document);
        break;
      default:
        throw new UnreachableCaseError(entry);
    }
  }
  return view;
}

/**
 * The view after a decision of the log. The entry of a decision does not
 * name its area: an entry has facts, not data of a display. The area is the
 * one whose decision gives the document of the entry (`expected`: the
 * document of the app after an accept, the proposal document after a
 * reject).
 */
function viewAfterLoggedDecision(
  view: MarkedView,
  entry: Extract<ChangeEntry, { type: "accept" | "reject" }>,
  expected: readonly unknown[],
): MarkedView {
  // In the log: the ID of each copy, with the ID of its original.
  const copyIds = new Map(
    Object.entries(entry.copies ?? {}).map(([copy, original]) => [
      original,
      copy,
    ]),
  );
  for (const { id } of areasOfView(view)) {
    const decided = decisionOf(view, id, entry.type, copyIds);
    if (sameDocument(decided.document, expected)) {
      return decided.view;
    }
  }
  throw new Error("A decision of the log is on no area of the marked view");
}

/** The view after a decision on one area, with the document that the decision changed. */
function decisionOf(
  view: MarkedView,
  area: number,
  type: "accept" | "reject",
  copyIds: ReadonlyMap<string, string>,
) {
  if (type === "accept") {
    const decided = viewAfterDecision(view, area, "apply", copyIds).view;
    return { view: decided, document: documentOf(decided.doc) };
  }
  const decided = viewAfterDecision(view, area, "revert", copyIds).view;
  return { view: decided, document: proposalDocumentOf(decided.doc) };
}
