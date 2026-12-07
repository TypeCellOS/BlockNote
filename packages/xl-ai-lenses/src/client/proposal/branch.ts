import type { BlockNoteEditor } from "@blocknote/core";
import type { BlockOperation, LensBlock } from "@blocknote/xl-ai/text-lens";

import {
  applyStep,
  createProposal,
  createProposalEditor,
  createProposalTarget,
  type Entry,
  forkPoint,
  hasOpenChanges,
  type KeptProposal,
  operationsTo,
  withEntry,
} from "../../proposal/index.js";
import { DocumentAgentAreaMark } from "../areaMark.js";
import type { BranchDefinition } from "../branch.js";
import {
  createDocumentAgentExtension,
  type DocumentAgentOptions,
} from "../documentAgentExtension.js";
import { changeOfProposalNode } from "./areas.js";
import {
  checkCanShowProposal,
  clearDisplay,
  clearProposal,
  mainDocumentOf,
  sameDocument,
  selectionOfDisplay,
} from "./display.js";
import { markedViewDisplay } from "./markedView/index.js";
import { netDifferenceDisplay } from "./netDifference/index.js";
import type { CreateReviewDisplay } from "./reviewDisplay.js";
import { DocumentAgentSuggestionMarks } from "./suggestionMarks.js";

// TODO: a save that does not arrive (for example the network is down). The
// store of the app sees it, and the package does not (see `saveProposal`).
// This contract does not say one thing that an app needs for its own
// retry (that each save has the full proposal is in `saveProposal`):
// - After an accept, the document and the proposal belong together: the
//   accept changes the two. If only one of the two saves arrives and the
//   page loads again, the editor throws (see `resumeReview`): the open
//   changes cannot continue.
// The fix: say it here, or one call that gives the app the document and
// the proposal together.

// REVIEW: a decision to check. The rule for two writers of one kept
// proposal is in the store of the app: `saveProposal` gives no result, and
// the package does not see a refusal. The app stops the run itself after a
// refusal (the example `10-document-agent-ai-elements` has none: the last
// save wins).
// The other option is a store interface of the package with a version, and
// a state of the extension for a refusal.
/**
 * The options of the document agent extension with the proposal: how an
 * app keeps the proposal of one document, with the document. With them, a
 * review continues after a reload of the page (the extension continues it
 * when the editor has its document), each person who opens the document
 * gets the same open
 * changes, and an editor can open a review that a run without an editor
 * made (such a run puts its proposal into the store of the app).
 *
 * A document has one proposal. It is not the proposal of a chat: a new
 * chat on the document uses the same proposal, and an app keeps its chats
 * in a different place. `hasOpenChanges` tells if a kept proposal has a
 * review to continue.
 *
 * A proposal cannot merge. If two editors can load the same kept proposal
 * (two tabs, or two persons), and each save has the document and the
 * proposal together, the last save wins: the stored pair always belongs
 * together. But the work of the other editor is gone, and its chat can say
 * that the agent made a change that the document does not have: the agent
 * then takes that change for a reject. The example
 * `10-document-agent-ai-elements` does this, for one writer at a time. An
 * app that must not lose such work refuses a save that is not on the
 * version that its editor loaded, and that editor loads the document and
 * the proposal again.
 */
export type ProposalOptions = {
  /**
   * The kept proposal of the document, from the store of the app. The
   * extension reads it one time, at its first use, and then changes its
   * own copy. Thus an app with a store on a server loads the proposal with
   * the document, before it makes the editor. Without it, the document
   * gets a new proposal.
   */
  initialProposal?: KeptProposal;
  /**
   * Gets the proposal after each entry, for the store of the app. Without
   * it, the proposal is gone after a reload of the page.
   *
   * It can return a promise, for example of a save on a server. A tool call
   * gives its output only after that promise ended. Thus the agent does
   * not continue on a change that the store does not have, and an app that
   * refuses a save can stop the run before the output goes to the model. A
   * save that does not arrive (the server does not answer, or the browser
   * is offline) is an expected failure: the store of the app gives it as a
   * value, and ends the promise. Each save has the full proposal, thus a
   * later save that arrives repairs it (the example sends the newest value
   * with its next save). A rejection of the promise is a fault of the
   * code: the tool call then
   * fails with a fixed text, the error goes on to the app (see
   * `runChatToolCall`), and each later tool call of the editor fails too. A
   * decision of the user does not wait for its save.
   */
  saveProposal?: (kept: KeptProposal) => void | Promise<void>;
};

/**
 * The proposal as a branch: the tool calls write to a proposal, and the
 * editor shows the changes of the proposal as suggestions. The editor is
 * read-only during the review: the suggestions are in the document of the
 * editor.
 *
 * The display of the review is its own unit (see `reviewDisplay.ts`): it
 * shows the changes, gives their areas, and makes the decision on one area.
 * `createDisplay` makes it: the package has two displays, each in its own
 * folder. A decision on one place of a moved block can keep the block at
 * both places: then one of them is a copy with new IDs (see
 * `decidedDocument`).
 */
function proposalBranch(
  editor: BlockNoteEditor<any, any, any>,
  options: ProposalOptions | undefined,
  createDisplay: CreateReviewDisplay,
): BranchDefinition {
  let session: ProposalSession | undefined;
  /** The session of the editor, from its first use on: the editor has its document then. */
  function current(): ProposalSession {
    session ??= proposalSession(editor, options);
    return session;
  }

  const display = createDisplay(editor, current);

  return {
    readOnly: true,
    extensions: [
      DocumentAgentSuggestionMarks(),
      DocumentAgentAreaMark({ changesIn: () => changeOfProposalNode }),
    ],
    target: {
      step: (run, toolCallId) => current().target.step(run, toolCallId),
    },
    startReview() {
      // Again before the first change: a different source can add
      // suggestion marks to the document after the start of the editor.
      checkCanShowProposal(editor);
      current().startReview();
    },
    resumeReview() {
      // At once: an editor that cannot show a review must refuse before a
      // request, not fail at the first change of the agent.
      checkCanShowProposal(editor);
      if (!hasOpenChanges(current().proposal())) {
        return false;
      }
      // The open changes are relative to the fork point. On a different
      // document, the display would show the difference as changes of the
      // agent. Only a fault of the app gives a different document: a save
      // of only one of the two values, or a change of the document past the
      // editor.
      if (!sameDocument(editor.document, current().forkPoint())) {
        throw new Error(
          "The document of the editor is not the document of the kept proposal: its open changes cannot show. Save the document and the proposal together (see `saveProposal`), and change the document only through the editor.",
        );
      }
      return true;
    },
    selection: () => selectionOfDisplay(editor),
    hasChanges: () => display.hasChanges(),
    show: () => display.show(),
    areas: () => display.areas(),
    accept: (area) => display.accept(area),
    reject: (area) => display.reject(area),
    acceptAll() {
      current().accept(current().document());
    },
    rejectAll() {
      // No check of the document: a reject writes nothing to it. Thus
      // "reject all" also ends a review after a change of a different
      // writer.
      clearProposal(editor);
      current().reject(current().forkPoint());
    },
    endReview() {
      // The display is empty here: a decision cleared it, or no change of
      // the agent is left.
      current().reviewEnd();
      display.reset();
    },
    mainDocument: () => mainDocumentOf(editor),
    // Each editor has its own copy of the proposal, and only the extension
    // changes it: a change of a different page does not come into this
    // editor.
    onDocumentChange: () => () => {},
  };
}

type ProposalSession = ReturnType<typeof proposalSession>;

/**
 * The proposal of a document in one session of an editor: from the load of
 * the editor to its end. A proposal has zero or more reviews, one after
 * the other: a review is the time in which changes of the agent are open.
 * The session keeps three things:
 *
 * - The proposal: the origin, and an entry for each thing that occurred
 *   after it (see `Entry`). It starts as the initial proposal of the app,
 *   and the app gets it after each entry (`saveProposal`).
 * - A working copy of the proposal document. The tool calls write to it,
 *   and the display shows its difference to the document of the editor.
 *   Thus no tool call and no decision replays the entries.
 * - The fork point: the document of the editor without the open changes.
 *
 * Each function here that adds an entry also makes the change that the
 * entry records. No other code adds an entry or writes to the working copy.
 *
 * In the first version, no other writer changes the document during a
 * review. Thus the document of the editor is the fork point during a
 * review. Between two reviews, the user can change the document: the start
 * of the next review takes that change into the proposal.
 */
function proposalSession(
  editor: BlockNoteEditor<any, any, any>,
  options: ProposalOptions | undefined,
) {
  let proposal =
    options?.initialProposal?.proposal ?? createProposal(editor.document);
  const workingCopy = createProposalEditor(editor.schema, proposal);
  let fork: readonly LensBlock[] = forkPoint(editor.schema, proposal);

  /**
   * Adds the entry, and gives the proposal to the app. Returns the
   * promise of the save, if the app gives one: a tool call waits for it,
   * and a decision does not (`void`).
   */
  function keep(entry: Entry): void | Promise<void> {
    proposal = withEntry(proposal, entry);
    return options?.saveProposal?.({ proposal });
  }

  return {
    proposal: () => proposal,
    /** The proposal document: the blocks of the working copy. */
    document: (): readonly LensBlock[] => workingCopy.document,
    forkPoint: () => fork,
    /**
     * The target of the tool calls: each one writes to the working copy,
     * and gives an entry. A tool call gives its output after the save of
     * its entry ended.
     */
    target: createProposalTarget({ editor: workingCopy, onEntry: keep }),
    /**
     * The start of a review: no change is open, and the fork point is the
     * document of the editor.
     */
    startReview() {
      if (!sameDocument(editor.document, fork)) {
        // The document changed between two reviews, for example by an edit
        // of the user. No change is open, thus the working copy is the fork
        // point: the two get the change.
        const operations = write(workingCopy, editor.document);
        void keep({ type: "outside-change", operations });
        fork = editor.document;
      }
    },
    /**
     * An accept: the document of the editor gets the blocks, as one step of
     * the undo history. The fork point moves with it.
     */
    accept(blocks: readonly LensBlock[], copies?: CopyMap) {
      // The accept is a change of the fork point: the display must be gone,
      // and the document must be the fork point.
      clearDisplay(editor, fork);
      void keep(decision("accept", write(editor, blocks), copies));
      fork = editor.document;
    },
    /**
     * A reject: the working copy gets the blocks. The next tool call works
     * on the proposal without the rejected changes.
     */
    reject(blocks: readonly LensBlock[], copies?: CopyMap) {
      void keep(decision("reject", write(workingCopy, blocks), copies));
    },
    /** The end of a review: no change is open. The session continues. */
    reviewEnd() {
      void keep({ type: "review-end" });
    },
  };
}

/**
 * Gives the document of an editor the blocks, as one transaction, and
 * returns the operations for the entry of that step (see `applyStep`).
 */
function write(
  editor: BlockNoteEditor<any, any, any>,
  blocks: readonly LensBlock[],
): BlockOperation[] {
  return applyStep(editor, operationsTo(editor, blocks));
}

/** The copies of a decision on one area (see `documentWithAcceptedArea`): the ID of each copy, with the ID of its original. */
type CopyMap = ReadonlyMap<string, string>;

/** The entry of a decision. It has the copies of the decision, if the decision made copies. */
function decision(
  type: "accept" | "reject",
  operations: BlockOperation[],
  copies: CopyMap | undefined,
): Entry {
  if (copies === undefined || copies.size === 0) {
    return { type, operations };
  }
  return { type, operations, copies: Object.fromEntries(copies) };
}

/**
 * The document agent extension with the proposal: the changes of the agent
 * show as suggestions in the editor, and the user accepts or rejects them,
 * all at once or one area at a time. It adds the suggestion marks to the
 * editor (`DocumentAgentSuggestionMarks`), and the mark of one area
 * (`DocumentAgentAreaMark`).
 */
export const DocumentAgentExtension = createDocumentAgentExtension<
  ProposalOptions & DocumentAgentOptions
>((editor, options) => proposalBranch(editor, options, netDifferenceDisplay));

/**
 * Experimental: the document agent extension with the proposal, with the
 * marked-view display. It is `DocumentAgentExtension` with a different
 * display of the changes: a suggestion stays from the tool call that made
 * it to a decision, and the reasons of an area come from its suggestions
 * (see `markedView/README.md`). An editor has one of the two extensions.
 *
 * One of the two displays goes away in a later version.
 */
export const MarkedViewDocumentAgentExtension = createDocumentAgentExtension<
  ProposalOptions & DocumentAgentOptions
>((editor, options) => proposalBranch(editor, options, markedViewDisplay));
