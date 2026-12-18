import { getNearestBlockPos } from "@blocknote/core";
import type { Mark, Node } from "prosemirror-model";
import type { Transaction } from "prosemirror-state";

import type { AreaChange } from "../areaText.js";

// The areas of the display of a proposal. The user decides on an area.
//
// An area is a continuous run of suggestions in the document of the
// display: no unchanged text and no unchanged block is between them. A run
// can go over the boundary of a block, for example from the end of one
// paragraph to the start of the next paragraph. Thus two changes with
// unchanged text between them are two areas, also in one block. Decided by
// the user on 27 November 2026, as Word and Google Docs do.
//
// The two places of a moved block are two areas: a removal at the old place
// and an insertion at the new place. Each place joins the changes next to
// it by the rule above. Decided by the user on 28 November 2026: with one
// area for the two places, a decision at one place changes the document at
// the other place, and the display does not show that link.
//
// A mark has the number of its area as its attribute `area`. Its `id` stays
// the ID that the library gave it: for the library, marks of one kind with
// one ID at the two sides of a block boundary are one suggestion that
// contains the boundary, and its commands then join the two blocks. An area
// can go over a boundary that did not change, thus it cannot be that ID.

/**
 * The names of the marks that show a suggestion (see `suggestionMarks.ts`).
 *
 * @internal
 */
export const SUGGESTION_MARKS = ["insertion", "deletion", "modification"];

/**
 * Gives each suggestion in the document of `tr` the number of its area (the
 * attribute `area`). The areas have the numbers 1, 2, 3 and so on, in the
 * sequence of the document.
 *
 * @internal
 */
export function numberAreas(tr: Transaction): void {
  const marked = markedNodes(tr.doc);
  const runs = runsOf(tr.doc, marked);
  for (const item of marked) {
    const run = runs.findIndex(
      ({ from, to }) => item.pos >= from && item.pos + item.node.nodeSize <= to,
    );
    if (run === -1) {
      // The runs come from the same nodes: each one is in a run.
      throw new Error("A suggestion of the display is in no area");
    }
    setArea(tr, item, run + 1);
  }
}

/**
 * Gives the last block of each area of the document: the returned function
 * gets the number of an area (see `numberAreas`), and gives the ID of the
 * last block with a suggestion of that area, in the sequence of the
 * document. The block of a suggestion is the marked block itself, or the
 * block that has the marked text or content.
 *
 * @internal
 */
export function lastBlockOfEachArea(doc: Node): (area: number) => string {
  const blocks = new Map<number, string>();
  for (const { node, pos } of markedNodes(doc)) {
    const id: unknown = getNearestBlockPos(doc, pos).node.attrs.id;
    if (typeof id !== "string") {
      throw new Error("A block of the document has no ID");
    }
    for (const mark of node.marks.filter(isSuggestion)) {
      // A later block of the area replaces an earlier block.
      blocks.set(areaOf(mark), id);
    }
  }
  return (area) => {
    const id = blocks.get(area);
    if (id === undefined) {
      throw new Error(`The document has no area ${area}`);
    }
    return id;
  };
}

/**
 * The area of a suggestion mark (see `numberAreas`).
 *
 * @internal
 */
export function areaOf(mark: Mark): number {
  const area: unknown = mark.attrs.area;
  if (typeof area !== "number") {
    throw new Error("A suggestion of the display has no area");
  }
  return area;
}

/**
 * True if the mark shows a suggestion (see `SUGGESTION_MARKS`).
 *
 * @internal
 */
export function isSuggestion(mark: Mark): boolean {
  return SUGGESTION_MARKS.includes(mark.type.name);
}

/**
 * The change of a node of the display of a proposal (see `ChangeOfNode`):
 * the area and the kind of its suggestion mark.
 *
 * @internal
 */
export function changeOfProposalNode(node: Node): AreaChange | undefined {
  const mark = node.marks.find(isSuggestion);
  if (mark === undefined) {
    return undefined;
  }
  return { area: areaOf(mark), kind: kindOf(mark) };
}

/** The kind of a mark of an insertion or a removal; a change of a format or a type has none. */
function kindOf(mark: Mark): AreaChange["kind"] {
  if (mark.type.name === "insertion") {
    return "inserted";
  }
  if (mark.type.name === "deletion") {
    return "removed";
  }
  return undefined;
}

/** A node with a suggestion mark, and its position in the document. */
type MarkedNode = { node: Node; pos: number };

/** A run of suggestions: the range from its first mark to its last mark. */
type Run = { from: number; to: number };

/** The nodes with a suggestion mark, in the sequence of the document. */
function markedNodes(doc: Node): MarkedNode[] {
  const found: MarkedNode[] = [];
  doc.descendants((node, pos) => {
    if (node.marks.some(isSuggestion)) {
      found.push({ node, pos });
    }
    return true;
  });
  return found;
}

/**
 * The runs of the marked nodes. A marked node joins the last run if it
 * starts in that run (the text in a marked block), or if only the ends and
 * the starts of nodes are between them.
 */
function runsOf(doc: Node, marked: readonly MarkedNode[]): Run[] {
  const runs: Run[] = [];
  for (const { node, pos } of marked) {
    const end = pos + node.nodeSize;
    const last = runs.at(-1);
    if (
      last !== undefined &&
      (pos <= last.to || onlyBoundaries(doc, last.to, pos))
    ) {
      last.to = Math.max(last.to, end);
    } else {
      runs.push({ from: pos, to: end });
    }
  }
  return runs;
}

/**
 * Returns true if the range has only the ends and the starts of nodes: no
 * text, and no full node (for example an empty paragraph, an image or a
 * line break). The start of a node with a changed type or attribute is not
 * in the range: that node has a mark, thus it is in a run.
 */
function onlyBoundaries(doc: Node, from: number, to: number): boolean {
  // Each end and each start is one position. Thus the range has only these
  // if it has one position for each level that it goes up and down.
  const $from = doc.resolve(from);
  const shared = $from.sharedDepth(to);
  return to - from === $from.depth - shared + (doc.resolve(to).depth - shared);
}

/**
 * Gives the suggestion marks of the node their area. A mark step does not
 * move a position, thus the positions of the other marked nodes stay
 * correct.
 */
function setArea(tr: Transaction, { node, pos }: MarkedNode, area: number) {
  for (const mark of node.marks) {
    if (isSuggestion(mark) && mark.attrs.area !== area) {
      const numbered = mark.type.create({ ...mark.attrs, area });
      // Remove the old mark first: a "modification" mark does not exclude
      // a mark of its own type.
      if (node.isInline) {
        tr.removeMark(pos, pos + node.nodeSize, mark);
        tr.addMark(pos, pos + node.nodeSize, numbered);
      } else {
        tr.removeNodeMark(pos, mark);
        tr.addNodeMark(pos, numbered);
      }
    }
  }
}
