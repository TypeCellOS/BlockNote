import type { Mark, Node } from "prosemirror-model";
import type { Transaction } from "prosemirror-state";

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

/**
 * The names of the marks that show a suggestion (see `suggestionMarks.ts`).
 *
 * @internal
 */
export const SUGGESTION_MARKS = ["insertion", "deletion", "modification"];

/**
 * Gives each suggestion in the document of `tr` the number of its area as
 * its ID. The areas have the numbers 1, 2, 3 and so on, in the sequence of
 * the document.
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
    setArea(tr, item, run + 1);
  }
}

/** A node with a suggestion mark, and its position in the document. */
type MarkedNode = { node: Node; pos: number };

/** A run of suggestions: the range from its first mark to its last mark. */
type Run = { from: number; to: number };

function isSuggestion(mark: Mark): boolean {
  return SUGGESTION_MARKS.includes(mark.type.name);
}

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
 * Gives the suggestion marks of the node the area as their ID. A mark step
 * does not move a position, thus the positions of the other marked nodes
 * stay correct.
 */
function setArea(tr: Transaction, { node, pos }: MarkedNode, area: number) {
  for (const mark of node.marks) {
    if (isSuggestion(mark) && mark.attrs.id !== area) {
      const numbered = mark.type.create({ ...mark.attrs, id: area });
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
