import type { Block, PartialBlock } from "@blocknote/core";

import type { Area } from "./suggestions.js";

// The blocks of an area that adds blocks (see `areasOf`): what the
// suggestion document must have before Yjs can accept such an area. The
// functions work on the blocks of the two documents, without an editor.

// AGENT-REVIEW (high): The limit of two tabs is more severe than the KNOWN
// tests of 54 show: after two copies (two blocks with one ID), each later tool
// call of the agent fails on the full document ("This tool call failed: a
// fault in the app"), also an edit of a different block, and the user cannot
// see why. Probe:
// prepared-iterations/candidates/opus-review/yjs14/zzProbeAfterDouble.browser.test.ts.
// Until Yjs can revert a deletion, a rule of the product removes most cases:
// only the user who asked decides, and each editor of the document is
// read-only during a review.
//
// A limit of the new ID below: two editors that accept the new place of a
// moved block before the update of the other editor arrives give the block
// a new ID each, and Yjs keeps the two blocks. The reject of Yjs and "Reject
// all" of Yjs have the same limit for a removal (see `decideArea`). The
// tests with "KNOWN:" for two tabs in `branch.browser.test.ts` show each
// case.

// REVIEW: a decision to check. In a Y.Doc, a block that the agent moved is
// a removed block at its old place and a new block with the same ID at its
// new place: two areas. An accept of the new place while the main document
// has the block at its old place must not give the main document two blocks
// with one ID. Thus the new block then gets a new ID. The proposal mode has
// the same rule for its copies. The other option: one area for the two
// places of a moved block.

/**
 * The blocks that the suggestion document gets before the accept of an
 * area that adds blocks: the blocks `suggestion`, with no ID for a new
 * block of the area, and for a block in it, if `main` has a block with that
 * ID also after the accept. The lens gives a block without an ID a new ID.
 *
 * @internal
 */
export function blocksForAccept(
  suggestion: readonly Block<any, any, any>[],
  main: readonly Block<any, any, any>[],
  area: AreaBlocks,
): PartialBlock<any, any, any>[] {
  const taken = idsOf(withoutBlocks(main, area.removedBlocks));
  return withFreeIdsOf(suggestion, area.newBlocks, taken);
}

/** The IDs of the blocks of a document, with their child blocks. */
function idsOf(blocks: readonly Block<any, any, any>[]): Set<string> {
  const ids = new Set<string>();
  function add(block: Block<any, any, any>) {
    ids.add(block.id);
    block.children.forEach(add);
  }
  blocks.forEach(add);
  return ids;
}

/** The blocks without the blocks with these IDs, also in their child blocks. */
function withoutBlocks(
  blocks: readonly Block<any, any, any>[],
  ids: readonly string[],
): Block<any, any, any>[] {
  return blocks
    .filter((block) => !ids.includes(block.id))
    .map((block) => ({
      ...block,
      children: withoutBlocks(block.children, ids),
    }));
}

/** The blocks, with `withFreeIds` for each block with one of these IDs, also in their child blocks. */
function withFreeIdsOf(
  blocks: readonly Block<any, any, any>[],
  ids: readonly string[],
  taken: ReadonlySet<string>,
): PartialBlock<any, any, any>[] {
  return blocks.map((block) => {
    if (ids.includes(block.id)) {
      return withFreeIds(block, taken);
    }
    return { ...block, children: withFreeIdsOf(block.children, ids, taken) };
  });
}

/** The block without its ID, and without the ID of each block in it, if that ID is `taken`. */
function withFreeIds(
  block: Block<any, any, any>,
  taken: ReadonlySet<string>,
): PartialBlock<any, any, any> {
  return {
    ...block,
    id: taken.has(block.id) ? undefined : block.id,
    children: block.children.map((child) => withFreeIds(child, taken)),
  };
}

/** The blocks that an area removes and adds (see `Area`). */
type AreaBlocks = Pick<Area, "removedBlocks" | "newBlocks">;
