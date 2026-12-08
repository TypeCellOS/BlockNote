import type { BlockNoteEditor } from "@blocknote/core";
import { SuggestionsExtension } from "@blocknote/core/y";
import type { Mark, Node } from "prosemirror-model";
import { EditorState, type Transaction } from "prosemirror-state";

import type { AreaChange, ChangeOfNode } from "../areaText.js";

// The suggestions of core in the editor of a review: the commands, the
// areas that the editor shows, and the document that the agent reads.

/** The names of the suggestion marks of core. */
const suggestionMarks = new Set([
  "y-attributed-insert",
  "y-attributed-delete",
  "y-attributed-format",
]);

/**
 * The suggestion commands of core in the editor.
 *
 * @internal
 */
export function suggestionsOf(editor: BlockNoteEditor<any, any, any>) {
  const extension = editor.getExtension(SuggestionsExtension);
  if (extension === undefined) {
    throw new Error(
      "The editor has no suggestions extension: give it a collaboration with a suggestion document",
    );
  }
  return extension;
}

/**
 * One area of a document that the editor shows: its range, the IDs of the
 * blocks that it removes and of the blocks that it adds, and if it removes
 * a row of a table. A change of text in a block that stays has no such
 * blocks and no such row.
 *
 * @internal
 */
export type Area = {
  from: number;
  to: number;
  removedBlocks: string[];
  newBlocks: string[];
  removesRow: boolean;
};

/**
 * The areas of a document that the editor shows, in the sequence of the
 * document: the changes with nothing between them (see `changesOf`). Yjs
 * decides such a run of suggestions as one unit.
 *
 * @internal
 */
export function areasOf(doc: Node): Area[] {
  const areas: Area[] = [];
  for (const change of changesOf(doc)) {
    let area = areas.at(-1);
    if (area === undefined || area.to !== change.from) {
      const { from, to } = change;
      area = { from, to, removedBlocks: [], newBlocks: [], removesRow: false };
      areas.push(area);
    }
    area.to = change.to;
    if (change.what === "block" && change.kind === "removed") {
      area.removedBlocks.push(change.blockId);
    } else if (change.what === "block") {
      area.newBlocks.push(change.blockId);
    } else if (change.what === "row" && change.kind === "removed") {
      area.removesRow = true;
    }
  }
  return areas;
}

/**
 * The change of each node of a document that the editor shows (see
 * `ChangeOfNode`): a new or removed block, a new or removed row of a
 * table, and a text with a suggestion mark are a change of their area.
 *
 * @internal
 */
export function changesOfDocument(doc: Node): ChangeOfNode {
  const areas = areasOf(doc);
  const changes = new Map(
    changesOf(doc).map((change) => [change.from, change]),
  );
  return (_node, pos) => {
    const change = changes.get(pos);
    if (change === undefined) {
      return undefined;
    }
    const index = areas.findIndex(({ from, to }) => from <= pos && pos < to);
    if (index === -1) {
      throw new Error("A suggestion of the editor is in no area");
    }
    return { area: index + 1, kind: change.kind };
  };
}

/**
 * The change from a document that the editor shows to the document that
 * the agent reads (the suggestion document): the content with a delete
 * mark goes.
 *
 * @internal
 */
export function withoutDeletedContent(doc: Node): Transaction {
  const tr = EditorState.create({ doc }).tr;
  const deleted: { from: number; to: number }[] = [];
  doc.descendants((node, pos) => {
    if (node.marks.some((mark) => mark.type.name === "y-attributed-delete")) {
      deleted.push({ from: pos, to: pos + node.nodeSize });
      return false;
    }
    return true;
  });
  // From the end: a deletion does not move the positions before it.
  for (const { from, to } of deleted.reverse()) {
    tr.delete(from, to);
  }
  return tr;
}

/**
 * A change that the editor shows: a new or removed block with its ID, a new
 * or removed row of a table, or a text with a suggestion mark.
 */
type Change = { from: number; to: number } & (
  | { what: "block"; kind: "inserted" | "removed"; blockId: string }
  | { what: "row"; kind: "inserted" | "removed" }
  | { what: "text"; kind: AreaChange["kind"] }
);

/**
 * The changes of a document that the editor shows, in the sequence of the
 * document. A change is a block or a row of a table with an insert mark or
 * a delete mark (new or removed), or a text with a suggestion mark. The
 * content of such a block or row is no change of its own: for Yjs, the
 * block or the row is the suggestion, and Yjs decides it at its position.
 *
 * FUTURE: a change of only an attribute of a block (the mark
 * "y-attributed-attrs") is no change here. Yjs has no decision for it at a
 * place: the user decides it only with "Accept all" and "Reject all".
 *
 * FUTURE: a new or removed column of a table is a new or removed cell in
 * each row. A cell is no change here, only its text is. Measured: a
 * decision of Yjs at the position of one cell gives a table whose rows have
 * different numbers of cells, and the editor then adds empty cells. A
 * column needs one decision for its cells in each row.
 */
function changesOf(doc: Node): Change[] {
  const changes: Change[] = [];
  doc.descendants((node, pos) => {
    const range = { from: pos, to: pos + node.nodeSize };
    const kind = kindOf(node.marks);
    if (kind !== undefined && node.type.isInGroup("bnBlock")) {
      const blockId: unknown = node.attrs.id;
      if (typeof blockId !== "string") {
        throw new Error("A block of the document has no ID");
      }
      changes.push({ ...range, what: "block", kind, blockId });
      return false;
    }
    if (kind !== undefined && node.type.spec.tableRole === "row") {
      changes.push({ ...range, what: "row", kind });
      return false;
    }
    if (isSuggestionText(node)) {
      changes.push({ ...range, what: "text", kind });
    }
    return true;
  });
  return changes;
}

/** True for a text with a suggestion mark. */
function isSuggestionText(node: Node): boolean {
  return (
    node.isText &&
    node.marks.some((mark) => suggestionMarks.has(mark.type.name))
  );
}

/** The kind of the change of a node with these marks: a change of a format has none. */
function kindOf(marks: readonly Mark[]): AreaChange["kind"] {
  if (marks.some((mark) => mark.type.name === "y-attributed-insert")) {
    return "inserted";
  }
  if (marks.some((mark) => mark.type.name === "y-attributed-delete")) {
    return "removed";
  }
  return undefined;
}
