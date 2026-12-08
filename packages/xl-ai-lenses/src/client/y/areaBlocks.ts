import type { Block, PartialBlock } from "@blocknote/core";

import type { Area } from "./suggestions.js";

// The blocks of an area that adds blocks or removes blocks (see `areasOf`):
// what the suggestion document must have before Yjs can decide such an
// area. The functions work on the blocks of the two documents, without an
// editor.

// AGENT-REVIEW (high): The limit of two tabs is more severe than the KNOWN
// tests of 54 show: after two copies (two blocks with one ID), each later tool
// call of the agent fails on the full document ("This tool call failed: a
// fault in the app"), also an edit of a different block, and the user cannot
// see why. Probe:
// prepared-iterations/candidates/opus-review/yjs14/zzProbeAfterDouble.browser.test.ts.
// Until Yjs can revert a deletion, a rule of the product removes most cases:
// only the user who asked decides, and each editor of the document is
// read-only during a review.
// REVIEW: a decision to check. Yjs cannot reject the removal of a block:
// its reject removes the block from the main document too (`@y/y`
// 14.0.0-rc.26; the probe `yjsDecisions.browser.test.ts` has the case).
// Thus the reject of an area with a removed block does not use the reject
// of Yjs. The suggestion document gets the blocks of the main document for
// the area (a copy of each removed block, and no new block), and then Yjs
// accepts the area. The main document then has the copy in the place of
// the removed block (new item IDs), as after the reject of removed text.
// The other option: wait for a release of Yjs that can revert a deletion,
// and give such an area no reject until then.
//
// A limit of each copy: two editors that reject the same area before the
// update of the other editor arrives make one copy each, and Yjs keeps the
// two copies. The main document then has the block two times with one ID,
// and the lens throws for the next tool call of the agent. The reject of
// Yjs for removed text and "Reject all" of Yjs have the same limit (the
// text two times), and so has the new ID of a moved block below (the block
// two times at its new place). The tests with "KNOWN:" for two tabs in
// `branch.browser.test.ts` show each case.

// AGENT-REVIEW (medium): The result of this rule depends on the order of the
// clicks. If the user rejects the two places of a move (for the user, nothing
// changed), the main document has the block with a new ID when the old place
// is rejected first, and with its ID in the other order; a chat that names the
// old ID then cannot find the block. "Reject the old place, accept the new
// place" gives the block two times (by design, a test). Probe:
// prepared-iterations/candidates/opus-review/yjs14/zzProbeMove.browser.test.ts.
// Repair (about 60 lines): one area for the two places of a moved block (pair
// them by ID in `areasOf`, and decide the two runs in one transaction, in a
// fixed order).
// REVIEW: a decision to check. In a Y.Doc, a block that the agent moved is
// a removed block at its old place and a new block with the same ID at its
// new place: two areas. A decision on one of them must not give a document
// two blocks with one ID. Thus the block of the place that the user decides
// later gets a new ID: the new block, at an accept while the main document
// has the block at its old place, and the copy, at a reject of the removal
// while the suggestion document has the block at its new place. The
// proposal mode has the same rule for its copies. The other option: one
// area for the two places of a moved block.

/**
 * The blocks that the suggestion document gets before the reject of an
 * area that removes blocks: the blocks `suggestion` without the new blocks
 * of the area, and with a copy of each removed block of the area at its
 * place in `main` (after the block that is before it there). A copy has no
 * ID if the suggestion document has a block with that ID at a different
 * place: the lens gives a block without an ID a new ID.
 *
 * Throws if `main` does not have a removed block of the area: without its
 * copy, the decision removes the block from the main document.
 *
 * @internal
 */
export function blocksForReject(
  suggestion: readonly Block<any, any, any>[],
  main: readonly Block<any, any, any>[],
  area: AreaBlocks,
): PartialBlock<any, any, any>[] {
  const staying = withoutBlocks(suggestion, area.newBlocks);
  const taken = idsOf(staying);
  let copies = 0;
  const blocks = withRemovedBlocks(
    staying,
    main,
    area.removedBlocks,
    (block) => {
      copies += 1;
      return withFreeIds(block, taken);
    },
  );
  if (copies !== area.removedBlocks.length) {
    throw new Error("A removed block of the area is not in the main document");
  }
  return blocks;
}

/**
 * The blocks that the suggestion document gets before the accept of an
 * area that adds blocks: the blocks `suggestion`, with no ID for a new
 * block of the area, and for a block in it, if `main` has a block with that
 * ID also after the accept.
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

/**
 * The blocks `staying` of the suggestion document, with a copy of each
 * removed block (`copyOf`) at its place in the main document.
 */
function withRemovedBlocks(
  staying: readonly Block<any, any, any>[],
  main: readonly Block<any, any, any>[],
  removed: readonly string[],
  copyOf: (block: Block<any, any, any>) => PartialBlock<any, any, any>,
): PartialBlock<any, any, any>[] {
  const blocks: PartialBlock<any, any, any>[] = staying.map((block) => ({
    ...block,
    children: withRemovedBlocks(
      block.children,
      main.find((each) => each.id === block.id)?.children ?? [],
      removed,
      copyOf,
    ),
  }));
  // The place of the next copy: after the block that is before it in the
  // main document.
  let at = 0;
  for (const block of main) {
    const index = blocks.findIndex((each) => each.id === block.id);
    if (removed.includes(block.id)) {
      blocks.splice(at, 0, copyOf(block));
      at += 1;
    } else if (index !== -1) {
      at = index + 1;
    }
  }
  return blocks;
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
