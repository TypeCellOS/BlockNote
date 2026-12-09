import type { BlockNoteEditor } from "@blocknote/core";
import type { BlockOperation } from "@blocknote/xl-ai/text-lens";

import { checkCanShowProposal } from "./client/proposal/display.js";
import {
  DocumentAgentExtension as NetDifferenceExtension,
  MarkedViewDocumentAgentExtension,
} from "./client/proposal/index.js";
import { markedViewDisplay } from "./client/proposal/markedView/index.js";
import { showView } from "./client/proposal/markedView/showView.js";
import {
  areasOfView,
  viewAfterToolCall,
  viewWithoutChanges,
} from "./client/proposal/markedView/view.js";
import { netDifferenceDisplay } from "./client/proposal/netDifference/index.js";
import { showProposal as showNetDifference } from "./client/proposal/netDifference/showProposal.js";
import { areasOf as areasOfNetDifference } from "./client/proposal/netDifference/suggestions.js";

// The display of a test run. The package has two displays of a proposal.
// A test that is true for each display gets the display from this file, and
// runs one time for each display:
//
// - `vp run test` and `vp run e2e:local` use the net-difference display;
// - with `VITE_PROPOSAL_DISPLAY=marked-view` before the command, the same
//   tests use the marked view.
//
// A test that is true for one display only is in the folder of that display
// and imports its code directly.

/** The display of this test run. */
export const DISPLAY = displayOfRun();

/** The document agent extension with the display of this test run. */
export const DocumentAgentExtension =
  DISPLAY === "marked-view"
    ? MarkedViewDocumentAgentExtension
    : NetDifferenceExtension;

/** Makes the display of this test run (see `ReviewDisplay`). */
export const createReviewDisplay =
  DISPLAY === "marked-view" ? markedViewDisplay : netDifferenceDisplay;

/**
 * Shows operations as suggestions, with the display of this test run. The
 * editor must not show a proposal now. For the marked view, the operations
 * are one tool call.
 */
export function showProposal(
  editor: BlockNoteEditor<any, any, any>,
  operations: readonly BlockOperation[],
): void {
  if (DISPLAY === "net-difference") {
    showNetDifference(editor, operations);
    return;
  }
  checkCanShowProposal(editor);
  const view = viewWithoutChanges(editor.prosemirrorState.doc);
  showView(editor, viewAfterToolCall(view, [...operations], "test").doc);
}

/** The areas that the editor shows, in the sequence of the document. */
export function areasOf(
  editor: BlockNoteEditor<any, any, any>,
): { id: number }[] {
  if (DISPLAY === "net-difference") {
    return areasOfNetDifference(editor);
  }
  return areasOfView(viewWithoutChanges(editor.prosemirrorState.doc));
}

function displayOfRun(): "net-difference" | "marked-view" {
  const named: unknown = import.meta.env.VITE_PROPOSAL_DISPLAY;
  if (named === undefined || named === "net-difference") {
    return "net-difference";
  }
  if (named === "marked-view") {
    return "marked-view";
  }
  throw new Error(
    `VITE_PROPOSAL_DISPLAY is ${JSON.stringify(named)}: it must be "net-difference" or "marked-view"`,
  );
}
