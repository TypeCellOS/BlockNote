import type { Block, ExtensionFactoryInstance } from "@blocknote/core";

import type { ToolTarget } from "../tools/index.js";

// The seam of the modes of the document agent in an editor: the extension
// (`documentAgentExtension.ts`) takes a branch, and each mode has its own
// branch (the proposal: `proposal/branch.ts`).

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
   * Starts a new branch from the document of the editor, and gives the
   * target that the tool calls of the review write to. Called at the start
   * of a review.
   */
  startReview(): ToolTarget;
  /** True if the branch has a change. Called at the end of each run. */
  hasChanges(): boolean;
  /** Shows the branch in the editor. Called after each tool call that changed the branch. */
  show(): void;
  /** Puts each change of the branch into the document of the editor. */
  acceptAll(): void;
  /** Removes each change of the branch: the document of the editor does not change. */
  rejectAll(): void;
  /**
   * Removes the branch: the editor shows its document again. Called at the
   * end of a review: after a decision, or after a run that changed nothing.
   */
  endReview(): void;
  /**
   * The document of the editor without the changes of the branch. Called
   * during a review. An app saves this document.
   */
  mainDocument(): Block<any, any, any>[];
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
