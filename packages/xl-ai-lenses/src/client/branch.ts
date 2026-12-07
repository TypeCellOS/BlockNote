import type { Block, ExtensionFactoryInstance } from "@blocknote/core";

import type { ToolTarget } from "../tools/index.js";
import type { AgentSelection } from "./selection.js";

// The seam of the modes of the document agent in an editor: the extension
// (`documentAgentExtension.ts`) takes a branch, and each mode has its own
// branch (the proposal: `proposal/branch.ts`).

/**
 * One area of the changes of the agent: changes with no unchanged text
 * between them. The user accepts or rejects an area as one unit.
 */
export type ReviewArea = {
  /** The number of the area: 1, 2, 3 and so on, in the sequence of the document. */
  id: number;
  /** Why the agent made the changes of the area: the reasons of its tool calls. */
  reasons: string[];
  /**
   * The ID of the last block with a change of the area, in the sequence of
   * the document. For example, a menu below the last block of the last area
   * does not cover a change.
   */
  lastBlockId: string;
};

/**
 * One kind of branch: the open changes of the agent, next to the document
 * of the editor. The extension calls these functions, an app does not.
 *
 * The branch is a seam inside the package, not an API: each mode exports
 * its own extension (for example `DocumentAgentExtension` of the proposal),
 * thus this type can change without a change for an app.
 *
 * @internal
 */
export type BranchDefinition = {
  /**
   * The target of the tool calls of a review: their changes go into the
   * branch. The branch has one target for its whole life.
   */
  target: ToolTarget;
  /**
   * Starts a review on the document of the editor. Called at the first
   * change of the agent, when no change is open.
   */
  startReview(): void;
  /**
   * Continues a review that the branch kept from an earlier session of the
   * editor (for example before a reload of the page): the extension then
   * shows it (`show`). Gives false if the branch kept no review, or if it
   * does not have the document of the editor yet. Called when the editor is
   * made, and at each mount, until it gives true.
   *
   * Throws if the editor cannot show the branch, or if the document of the
   * editor is not the document that the kept review expects.
   */
  resumeReview(): boolean;
  /**
   * The selection of the user in the document that the agent reads. Called
   * at the start of a request that is about the selection.
   */
  selection(): AgentSelection;
  /** True if the branch has a change. Called after each change of the branch. */
  hasChanges(): boolean;
  /** Shows the branch in the editor. Called after each tool call that changed the branch, and after a kept review continues. */
  show(): void;
  /**
   * The areas of the changes, in the sequence of the document. Called
   * after each change of the branch.
   */
  areas(): ReviewArea[];
  /**
   * Puts the changes of one area (its `id`) into the document of the
   * editor. The other changes stay in the branch.
   */
  accept(area: number): void;
  /**
   * Removes the changes of one area (its `id`) from the branch: the
   * document of the editor does not change.
   */
  reject(area: number): void;
  /** Puts each change of the branch into the document of the editor. */
  acceptAll(): void;
  /** Removes each change of the branch: the document of the editor does not change. */
  rejectAll(): void;
  /**
   * Ends the review: the branch has no open change, and the editor shows
   * its document. Called after a decision on the last change, or after a
   * tool call that removed the last change.
   */
  endReview(): void;
  /**
   * The document of the editor without the changes of the branch: without
   * a review, the document of the editor. An app saves this document.
   */
  mainDocument(): Block<any, any, any>[];
  /**
   * Calls `listener` after changes of the document of the editor that can
   * come from outside the extension, for example a decision or an edit in a
   * different editor of a shared document: the areas of a review can then
   * be different. The changes of one task come as one call, after the
   * task. Gives the function that ends the calls. Called when the editor
   * mounts.
   */
  onDocumentChange(listener: () => void): () => void;
  /**
   * True if the editor must be read-only from the start of a review to its
   * end. A branch sets it if it shows its changes in the document of the
   * editor: there, an edit of a user would not be an edit of the document.
   */
  readOnly: boolean;
  /**
   * The BlockNote extensions that the branch needs in the editor, for
   * example the marks of its display. The extension adds them.
   */
  extensions: ExtensionFactoryInstance[];
};
