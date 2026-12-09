import type { BlockNoteEditor } from "@blocknote/core";
import type { LensBlock } from "@blocknote/xl-ai/text-lens";

import type { Proposal } from "../../proposal/index.js";
import type { ReviewArea } from "../branch.js";

// The seam between the proposal branch and a display of its open review.
// The branch (`branch.ts`) keeps the session: the log and its two
// documents. A display shows the open changes of the session in the editor
// as suggestions, gives their areas, and makes the decision on one area.
// Each display has its own folder (`netDifference/`).

/**
 * The display of the open review of a session.
 *
 * @internal
 */
export type ReviewDisplay = {
  /** True if the display shows a change. */
  hasChanges(): boolean;
  /**
   * The areas of the shown changes, in the sequence of the document, each
   * with the reasons of its tool calls.
   */
  areas(): ReviewArea[];
  /**
   * Shows the open changes of the session in the editor. The branch calls
   * it after each change of the session that the display did not make: a
   * tool call, and the start of a review that continues.
   */
  show(): void;
  /**
   * An accept of one area (its number): the session gets the document with
   * the changes of the area, and the editor shows the changes that are
   * left.
   */
  accept(area: number): void;
  /**
   * A reject of one area (its number): the session gets the proposal
   * document without the changes of the area, and the editor shows the
   * changes that are left.
   */
  reject(area: number): void;
  /** After the end of a review: the display shows no change. */
  reset(): void;
};

/**
 * What a display uses of the session of the editor (see `proposalSession`).
 *
 * @internal
 */
export type DisplaySession = {
  /** The proposal of the document: its log. */
  proposal(): Proposal;
  /** The proposal document. */
  document(): readonly LensBlock[];
  /** The document of the editor without the open changes. */
  forkPoint(): readonly LensBlock[];
  /**
   * An accept: the document of the editor gets the blocks. `copies`: the ID
   * of each copy that the decision made of a moved block, with the ID of
   * its original.
   */
  accept(
    blocks: readonly LensBlock[],
    copies?: ReadonlyMap<string, string>,
  ): void;
  /** A reject: the proposal document gets the blocks. `copies`: as for an accept. */
  reject(
    blocks: readonly LensBlock[],
    copies?: ReadonlyMap<string, string>,
  ): void;
};

/**
 * Makes the display of an editor. `session` gives the session of the
 * editor, from its first use on.
 *
 * @internal
 */
export type CreateReviewDisplay = (
  editor: BlockNoteEditor<any, any, any>,
  session: () => DisplaySession,
) => ReviewDisplay;
