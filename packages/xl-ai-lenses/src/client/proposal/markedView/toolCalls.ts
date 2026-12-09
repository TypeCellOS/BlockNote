import type { Mark, Node } from "prosemirror-model";

import { isSuggestion } from "../areas.js";
import { isBlockWithId, placeMark } from "../display.js";

// The tool calls of the suggestions of a marked view. A suggestion stays in
// the view from the tool call that made it to a decision, thus its tool
// calls are recorded when a tool call changes the view. Nothing is concluded
// later from two displays.

/**
 * The tool calls (their IDs) of each suggestion of a view, by the ID that
 * the library gave the suggestion.
 *
 * @internal
 */
export type ToolCalls = ReadonlyMap<number, readonly string[]>;

/**
 * The table of the tool calls after one step of a tool call changed the
 * view from `before` to `after`. Each suggestion in the changed range gets
 * the tool call, and the tool calls of each suggestion that is gone: a
 * change in a suggestion of an earlier tool call does not always get its
 * own mark (for example a removal in inserted text).
 *
 * @internal
 */
export function recorded(
  toolCalls: ToolCalls,
  before: Node,
  after: Node,
  toolCallId: string,
): Map<number, readonly string[]> {
  const result = withoutGone(toolCalls, after);
  const start = before.content.findDiffStart(after.content);
  const end = before.content.findDiffEnd(after.content);
  if (start === null || end === null || end === undefined) {
    return result;
  }
  const carried = [...toolCalls]
    .filter(([id]) => !result.has(id))
    .flatMap(([, calls]) => calls);
  for (const id of idsIn(after, start, Math.max(start, end.b))) {
    result.set(id, [
      ...new Set([...(result.get(id) ?? []), ...carried, toolCallId]),
    ]);
  }
  return result;
}

/**
 * The table without the suggestions that the document does not have.
 *
 * @internal
 */
export function withoutGone(
  toolCalls: ToolCalls,
  doc: Node,
): Map<number, readonly string[]> {
  const left = idsIn(doc, 0, doc.content.size);
  return new Map([...toolCalls].filter(([id]) => left.has(id)));
}

/**
 * The table with the tool calls of moved blocks. The old place of a moved
 * block has the block as it is in the document of the app, with each open
 * change of its content as a suggestion. The new place has the block with
 * these changes applied, as one insertion. Thus the insertion gets the tool
 * calls of each suggestion in the block at its old place.
 *
 * @internal
 */
export function withMovedBlocks(
  doc: Node,
  toolCalls: ToolCalls,
): Map<number, readonly string[]> {
  /** For each block in a removed place: the suggestions on it and in it. */
  const removed = new Map<string, Set<number>>();
  /** For each block in a new place: the insertion of the place. */
  const inserted = new Map<string, number>();
  /** Gives the suggestions on a node and in it. `place`: the place that the node is in. */
  function visit(node: Node, place: Mark | undefined): Set<number> {
    const own = placeMark(node);
    const here = place ?? own;
    // Not the removal of the place itself: its tool call removed the block
    // there, and did not change the block.
    const ids = new Set<number>(
      node.marks
        .filter((mark) => isSuggestion(mark) && mark !== own)
        .map((mark) => mark.attrs.id),
    );
    node.forEach((child) => {
      for (const id of visit(child, here)) {
        ids.add(id);
      }
    });
    if (isBlockWithId(node) && here?.type.name === "deletion") {
      removed.set(node.attrs.id, ids);
    } else if (isBlockWithId(node) && here?.type.name === "insertion") {
      inserted.set(node.attrs.id, here.attrs.id);
    }
    return ids;
  }
  visit(doc, undefined);
  const result = new Map(toolCalls);
  for (const [block, id] of inserted) {
    const calls = [...(removed.get(block) ?? [])].flatMap(
      (each) => toolCalls.get(each) ?? [],
    );
    result.set(id, [...new Set([...(result.get(id) ?? []), ...calls])]);
  }
  return result;
}

/** The IDs of the suggestions in a range: on each node that the range is in or touches. */
function idsIn(doc: Node, from: number, to: number): Set<number> {
  const ids = new Set<number>();
  function add(node: Node | null) {
    for (const mark of node?.marks.filter(isSuggestion) ?? []) {
      ids.add(mark.attrs.id);
    }
  }
  doc.nodesBetween(from, to, (node) => {
    add(node);
    return true;
  });
  // The text next to an empty range.
  for (const pos of [from, to]) {
    const $pos = doc.resolve(pos);
    for (let depth = $pos.depth; depth > 0; depth--) {
      add($pos.node(depth));
    }
    add($pos.nodeBefore);
    add($pos.nodeAfter);
  }
  return ids;
}
