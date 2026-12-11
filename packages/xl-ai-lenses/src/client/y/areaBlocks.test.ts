import type { Block, PartialBlock } from "@blocknote/core";
import { describe, expect } from "vite-plus/test";

import { blocksForAccept } from "./areaBlocks.js";

// The blocks that the suggestion document gets before the accept of an
// area with new blocks. The tests use blocks without content: the function
// reads only the IDs and the child blocks.

/** A paragraph with this ID and these child blocks. */
function block(
  id: string,
  children: Block<any, any, any>[] = [],
): Block<any, any, any> {
  return { id, type: "paragraph", props: {}, content: [], children };
}

/** The IDs of the blocks, each with the IDs of its child blocks if it has them. A block without an ID is `undefined`. */
function idsIn(blocks: readonly PartialBlock<any, any, any>[]): unknown[] {
  return blocks.map(({ id, children = [] }) =>
    children.length === 0 ? id : [id, idsIn(children)],
  );
}

describe("blocksForAccept", () => {
  it("keeps the ID of a new block that the main document does not have", () => {
    const main = [block("a")];
    const suggestion = [block("a"), block("new")];

    const blocks = blocksForAccept(suggestion, main, {
      removedBlocks: [],
      newBlocks: ["new"],
    });

    expect(blocks).toEqual(suggestion);
  });

  it("gives a new block, and a block in it, no ID if the main document keeps a block with that ID: a block that the agent moved", () => {
    const main = [block("a"), block("b", [block("c")])];
    // The old place of the block is a different area.
    const suggestion = [block("b", [block("c")]), block("a")];

    const blocks = blocksForAccept(suggestion, main, {
      removedBlocks: [],
      newBlocks: ["b"],
    });

    expect(idsIn(blocks)).toEqual([[undefined, [undefined]], "a"]);
  });

  it("keeps the ID of a new block if the area removes the block with that ID: a change of a block type", () => {
    const main = [block("a", [block("c")])];
    const suggestion = [block("a", [block("c")])];

    const blocks = blocksForAccept(suggestion, main, {
      removedBlocks: ["a"],
      newBlocks: ["a"],
    });

    expect(idsIn(blocks)).toEqual([["a", ["c"]]]);
  });

  it("keeps the ID of a new block in a block if the area removes the block with that ID there: a change of the type of a child block", () => {
    const main = [block("p", [{ ...block("a"), type: "heading" }])];
    const suggestion = [block("p", [block("a")])];

    const blocks = blocksForAccept(suggestion, main, {
      removedBlocks: ["a"],
      newBlocks: ["a"],
    });

    expect(idsIn(blocks)).toEqual([["p", ["a"]]]);
  });

  it("finds a new block in a block", () => {
    const main = [block("a"), block("b")];
    const suggestion = [block("a", [block("b")])];

    const blocks = blocksForAccept(suggestion, main, {
      removedBlocks: [],
      newBlocks: ["b"],
    });

    expect(idsIn(blocks)).toEqual([["a", [undefined]]]);
  });
});
