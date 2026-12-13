import { type Block, type BlockNoteEditor, docToBlocks } from "@blocknote/core";
import { UniqueID } from "@blocknote/core/extensions";
import type { LensBlock } from "@blocknote/xl-ai/text-lens";
import {
  applySuggestion,
  applySuggestionsInRange,
  revertSuggestion,
  revertSuggestions,
} from "@handlewithcare/prosemirror-suggest-changes";
import type { Mark, Node } from "prosemirror-model";
import {
  EditorState,
  Plugin,
  PluginKey,
  type Transaction,
} from "prosemirror-state";
import { fixTablesKey } from "prosemirror-tables";

import { type AgentSelection, selectionAfterChange } from "../selection.js";
import { areaOf, SUGGESTION_MARKS } from "./areas.js";

// The display of a proposal in an editor: the changes show as suggestion
// marks in the document of the editor. The suggestions of an area have the
// number of the area as their attribute `area` (see `areas.ts`). The library
// prosemirror-suggest-changes makes the marks and removes them. The
// repository patches its version 0.1.8 with fixes for the attributes of a
// type change and for a decision on one suggestion (see `patchedDependencies`
// in `pnpm-workspace.yaml`).
//
// This file has the part that each display has: the marks in the editor,
// a decision on one area, and the selection of the user in the proposal
// document. How the marks are made, and which tool calls an area has, is in
// the folder of a display (`netDifference/` and `markedView/`).
//
// The display is not a change of the document: it is not a step of the
// undo history, `editor.onChange` does not see it, and the table plugin of
// the editor does not repair it (see `displayTablesPlugin`). The editor
// must be read-only while it shows a proposal, because this code has no
// rules for text that a user types in a suggestion.
//
// The display uses `editor.exec`, not `editor.transact`: in a `transact`,
// its steps would join the change of the document of the outer `transact`
// and its undo step, but `exec` throws there. Also, the library gives its
// own transaction, and its revert is a ProseMirror command.

/**
 * The result of a decision is exactly the change that the display shows:
 * no space between two removed texts goes away (`collapseSpaces`).
 */
const EXACT = { collapseSpaces: false };

/**
 * Removes the display of a proposal. After it, the editor shows its document.
 *
 * @internal
 */
export function clearProposal(editor: BlockNoteEditor<any, any, any>): void {
  if (hasSuggestions(editor.prosemirrorState.doc)) {
    editor.exec((state, dispatch) =>
      revertSuggestions(state, (tr) => dispatch?.(asDisplay(tr))),
    );
  }
}

/**
 * The document of the editor without the display of a proposal:
 * `editor.document` has no suggestion marks, thus it has the inserted text
 * and the removed text as normal text. An app gets this document from the
 * extension (`mainDocument`).
 *
 * @internal
 */
export function mainDocumentOf(
  editor: BlockNoteEditor<any, any, any>,
): Block<any, any, any>[] {
  return documentOf(editor.prosemirrorState.doc);
}

/**
 * The document of the app that a document with suggestions shows: each
 * suggestion reverted.
 *
 * @internal
 */
export function documentOf(doc: Node): Block<any, any, any>[] {
  let reverted = doc;
  revertSuggestions(EditorState.create({ doc }), (tr) => {
    reverted = tr.doc;
  });
  return docToBlocks(reverted);
}

/**
 * The proposal document that a document with suggestions shows: each
 * suggestion applied.
 *
 * @internal
 */
export function proposalDocumentOf(doc: Node): Block<any, any, any>[] {
  return docToBlocks(appliedOf(doc).doc);
}

/**
 * The change that applies each suggestion of a document. Its document is
 * the proposal document, and its mapping gives the place of each position
 * in the proposal document.
 *
 * @internal
 */
export function appliedOf(doc: Node): Transaction {
  const state = EditorState.create({ doc });
  // Without a suggestion, the library can give no transaction: then the
  // change is empty.
  let applied = state.tr;
  applySuggestionsInRange(
    undefined,
    undefined,
    EXACT,
  )(state, (tr) => {
    applied = tr;
  });
  return applied;
}

/**
 * The document after an accept of one area: that area applied, and each
 * other area in the form of the document, because it is still open. The
 * branch writes this document into the editor. `copies`: see
 * `decidedBlocks`.
 *
 * @internal
 */
export function documentWithAcceptedArea(
  editor: BlockNoteEditor<any, any, any>,
  area: number,
): { document: Block<any, any, any>[]; copies: Map<string, string> } {
  const { blocks, copies } = decidedBlocks(editor, area, "apply");
  return { document: blocks, copies };
}

/**
 * The proposal document after a reject of one area: that area in the form
 * of the document, and each other area applied, because it is still open.
 * The branch keeps it as the next proposal document. `copies`: see
 * `decidedBlocks`.
 *
 * @internal
 */
export function proposalWithRejectedArea(
  editor: BlockNoteEditor<any, any, any>,
  area: number,
): { proposal: Block<any, any, any>[]; copies: Map<string, string> } {
  const { blocks, copies } = decidedBlocks(editor, area, "revert");
  return { proposal: blocks, copies };
}

/**
 * The selection of the user in the document that the agent reads: the
 * display with each change applied (the proposal document), or the
 * document if the editor shows no proposal. A selected text that the
 * proposal removes is not in it.
 *
 * @internal
 */
export function selectionOfDisplay(
  editor: BlockNoteEditor<any, any, any>,
): AgentSelection {
  // Without a display, the change is empty.
  return selectionAfterChange(editor, appliedOf(editor.prosemirrorState.doc));
}

/**
 * A document with suggestions after a decision on one area: the suggestions
 * of the area are applied (`apply`) or reverted (`revert`). The other areas
 * stay open.
 *
 * The two places of a moved block are two areas. If the decision keeps the
 * block at both places, the block at the place of the other area is a copy:
 * it and each block in it get a new ID, because an ID can be in a document
 * only one time. The other area is still open, thus the block keeps its ID
 * at the place that the user decided on. `copies` gives the original ID of
 * each new ID.
 *
 * `copyIds`: for a decision that the log has (a replay), the ID that each
 * copy has in the log, by the ID of its original.
 *
 * @internal
 */
export function decidedDocument(
  doc: Node,
  area: number,
  resolution: "apply" | "revert",
  copyIds?: ReadonlyMap<string, string>,
): { doc: Node; copies: Map<string, string> } {
  // A state without the plugins of the editor: `state.apply` runs the
  // `appendTransaction` of each plugin of the state, also of a plugin of the
  // app, and the result must be exactly the change that the display shows.
  let state = EditorState.create({ doc });
  const tr = state.tr;
  const copies = renewCopies(tr, area, resolution, copyIds);
  state = state.apply(tr);
  for (const id of suggestionIdsOf(state.doc, area)) {
    decisionOn(id, resolution)(state, (next) => {
      state = state.apply(next);
    });
  }
  return { doc: state.doc, copies };
}

/**
 * Throws if the editor cannot show a proposal: its schema has no suggestion
 * marks (`DocumentAgentSuggestionMarks`); it is bound to a Y.Doc, where the
 * marks would go into the shared document; or its document has suggestion
 * marks already, from a display or from a different source (for example a
 * suggestion mode of the app). A clear of the display would remove these
 * marks, and an inserted text with them, without an undo step.
 *
 * @internal
 */
export function checkCanShowProposal(
  editor: BlockNoteEditor<any, any, any>,
): void {
  for (const name of SUGGESTION_MARKS) {
    if (editor.pmSchema.marks[name] === undefined) {
      throw new Error(
        `The schema of the editor has no mark "${name}". Add DocumentAgentSuggestionMarks to the editor.`,
      );
    }
  }
  // The two Yjs bindings of core each add this extension.
  if (editor.getExtension("collaboration") !== undefined) {
    throw new Error(
      "The editor is bound to a Y.Doc: the suggestion marks of a proposal would go into the shared document",
    );
  }
  if (hasSuggestions(editor.prosemirrorState.doc)) {
    throw new Error(
      "The document of the editor has suggestion marks: from a display of a proposal, or from a different source",
    );
  }
}

/**
 * Removes the display. Throws if the document is then not the document
 * that the session expects: its fork point.
 *
 * @internal
 */
export function clearDisplay(
  editor: BlockNoteEditor<any, any, any>,
  expected: readonly LensBlock[],
) {
  clearProposal(editor);
  // A different document is a defect: a plain comparison would show the
  // change of the other writer as a change of the agent that removes it.
  if (!sameDocument(editor.document, expected)) {
    throw new Error(
      "The document changed during the run or the review of the agent",
    );
  }
}

/**
 * True if the two documents have the same blocks, with the same IDs.
 *
 * @internal
 */
export function sameDocument(one: readonly unknown[], two: readonly unknown[]) {
  return JSON.stringify(one) === JSON.stringify(two);
}

/** The key of `displayTablesPlugin`, and the meta of a transaction of the display. */
const displayKey = new PluginKey<boolean>("documentAgentDisplay");

/**
 * Marks a transaction as a change of the display, not of the document:
 * not a step of the undo history, no `editor.onChange` (`preventUpdate`
 * of Tiptap), and no repair of the table plugin (see
 * `displayTablesPlugin`). Thus an app that saves the document after each
 * change does not save a suggestion.
 *
 * @internal
 */
export function asDisplay(tr: Transaction): Transaction {
  return tr
    .setMeta("addToHistory", false)
    .setMeta("preventUpdate", true)
    .setMeta(displayKey, true);
}

/**
 * The plugin that stops the repair of the table plugin of the editor
 * (`tableEditing` of prosemirror-tables) on a transaction of the display.
 * The table plugin adds empty cells to each short row of a table that a
 * transaction changes. The display of a table can have rows with a
 * different number of cells: for a new column, the removed rows have one
 * cell less than the new rows. The added cells have no suggestion mark,
 * thus the clear of the display keeps them, and the document is then not
 * the document of the app.
 *
 * @internal
 */
export function displayTablesPlugin(): Plugin<boolean> {
  return new Plugin({
    key: displayKey,
    state: {
      init: () => false,
      // True if the last transaction is a transaction of the display, or a
      // transaction that a plugin added to one.
      apply(tr) {
        const root: Transaction | undefined = tr.getMeta("appendedTransaction");
        return isDisplay(tr) || (root !== undefined && isDisplay(root));
      },
    },
    // The repair is a transaction that the table plugin adds to a
    // transaction (`appendTransaction`). The filter gets the state after
    // that transaction.
    filterTransaction: (tr, state) =>
      tr.getMeta(fixTablesKey) === undefined || !displayKey.getState(state),
  });
}

/**
 * The IDs of a block and of the blocks in it.
 *
 * @internal
 */
export function blockIdsIn(node: Node): string[] {
  const ids: string[] = [];
  function visit(each: Node) {
    if (isBlockWithId(each)) {
      ids.push(each.attrs.id);
    }
    each.forEach(visit);
  }
  visit(node);
  return ids;
}

/**
 * The removal or the insertion of a node that can have blocks in it: a
 * block, or a group of child blocks (a block that moves into a block with
 * no child blocks is in a new group).
 *
 * @internal
 */
export function placeMark(node: Node): Mark | undefined {
  if (node.isInline) {
    return undefined;
  }
  return node.marks.find(
    (mark) => mark.type.name === "deletion" || mark.type.name === "insertion",
  );
}

/**
 * True for a block of BlockNote with an ID (a block container, a column).
 *
 * @internal
 */
export function isBlockWithId(node: Node): boolean {
  return node.type.isInGroup("bnBlock") && typeof node.attrs.id === "string";
}

/** True for a transaction of the display (see `asDisplay`). */
function isDisplay(tr: Transaction): boolean {
  return tr.getMeta(displayKey) === true;
}

/** Returns true if a node in the document has a suggestion mark. */
function hasSuggestions(doc: Node): boolean {
  let found = false;
  doc.descendants((node) => {
    if (node.marks.some((mark) => SUGGESTION_MARKS.includes(mark.type.name))) {
      found = true;
    }
    return !found;
  });
  return found;
}

/**
 * The blocks of the display with one area resolved with `resolution`, and
 * each other area the other way. Thus each other area keeps the form that it
 * has in the document that the decision changes (see
 * `documentWithAcceptedArea` and `proposalWithRejectedArea`).
 */
function decidedBlocks(
  editor: BlockNoteEditor<any, any, any>,
  area: number,
  resolution: "apply" | "revert",
): { blocks: Block<any, any, any>[]; copies: Map<string, string> } {
  const { doc, copies } = decidedDocument(
    editor.prosemirrorState.doc,
    area,
    resolution,
  );
  if (resolution === "apply") {
    return { blocks: documentOf(doc), copies };
  }
  return { blocks: proposalDocumentOf(doc), copies };
}

/** The command of the library for a decision on one of its suggestions. */
function decisionOn(id: number, resolution: "apply" | "revert") {
  if (resolution === "apply") {
    return applySuggestion(id, undefined, undefined, EXACT);
  }
  return revertSuggestion(id);
}

/**
 * The IDs that the library gave the suggestions of an area: its commands
 * decide on one ID. Throws if a suggestion of the library is in two areas:
 * a decision on one of them would then also decide a part of the other.
 */
function suggestionIdsOf(doc: Node, area: number): number[] {
  const inArea = new Set<number>();
  const outside = new Set<number>();
  doc.descendants((node) => {
    for (const mark of node.marks) {
      if (SUGGESTION_MARKS.includes(mark.type.name)) {
        (areaOf(mark) === area ? inArea : outside).add(mark.attrs.id);
      }
    }
    return true;
  });
  if ([...inArea].some((id) => outside.has(id))) {
    throw new Error("A suggestion of the display is in two areas");
  }
  return [...inArea];
}

/**
 * Gives new IDs to the copies that the decision makes. The old place of a
 * moved block has a removal, and its new place an insertion. The places in
 * `area` get `resolution`, and each other place gets the other decision.
 * Thus, if the decision keeps a block at a place in `area`, it also keeps
 * the block at its other place: the block there is the copy. A block is at
 * a place if the place is its own, or the place of a block that it is in:
 * a child that the agent took out of a moved block is in the old place of
 * that block, and has its own new place.
 */
function renewCopies(
  tr: Transaction,
  area: number,
  resolution: "apply" | "revert",
  copyIds: ReadonlyMap<string, string> | undefined,
): Map<string, string> {
  /** The blocks that stay at a place in the area. */
  const kept = new Set<string>();
  tr.doc.descendants((node) => {
    const mark = placeMark(node);
    if (
      mark !== undefined &&
      areaOf(mark) === area &&
      keeps(mark, resolution)
    ) {
      for (const id of blockIdsIn(node)) {
        kept.add(id);
      }
    }
    return true;
  });
  const copies = new Map<string, string>();
  tr.doc.descendants((node, pos) => {
    const mark = placeMark(node);
    if (mark === undefined || areaOf(mark) === area) {
      return true;
    }
    // A place of a different area: each block in it that stays in the
    // area is a copy. A new attribute does not move a position.
    renewId(tr, pos, node, kept, copies, copyIds);
    node.descendants((child, offset) => {
      renewId(tr, pos + 1 + offset, child, kept, copies, copyIds);
      return true;
    });
    return false;
  });
  return copies;
}

/** True if the decision keeps the block at its place: it applies an insertion, or it reverts a removal. */
function keeps(mark: Mark, resolution: "apply" | "revert"): boolean {
  if (mark.type.name === "insertion") {
    return resolution === "apply";
  }
  return resolution === "revert";
}

/**
 * Gives a block a new ID if its ID is in `ids`, and keeps its original ID in
 * `copies`. The new ID is the ID that `copyIds` has for the block, if it has
 * one.
 */
function renewId(
  tr: Transaction,
  pos: number,
  node: Node,
  ids: ReadonlySet<string>,
  copies: Map<string, string>,
  copyIds: ReadonlyMap<string, string> | undefined,
) {
  if (isBlockWithId(node) && ids.has(node.attrs.id)) {
    const id = copyIds?.get(node.attrs.id) ?? UniqueID.options.generateID();
    tr.setNodeAttribute(pos, "id", id);
    copies.set(id, node.attrs.id);
  }
}
