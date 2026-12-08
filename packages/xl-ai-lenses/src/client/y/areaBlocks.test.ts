import type { Block, PartialBlock } from "@blocknote/core";
import { describe, expect } from "vite-plus/test";

import { blocksForAccept, blocksForReject } from "./areaBlocks.js";

// The blocks that the suggestion document gets before a decision on an
// area with new blocks or removed blocks. The tests use blocks without
// content: the functions read only the IDs and the child blocks.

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

describe("blocksForReject", () => {
  it("puts a copy of a removed block after the block that is before it in the main document", () => {
    const main = [block("a"), block("b"), block("c")];
    const suggestion = [block("a"), block("c")];

    const blocks = blocksForReject(suggestion, main, {
      removedBlocks: ["b"],
      newBlocks: [],
    });

    expect(idsIn(blocks)).toEqual(["a", "b", "c"]);
  });

  it("puts the copies of removed blocks at the start, and one after the other", () => {
    const main = [block("a"), block("b"), block("c")];
    const suggestion = [block("c")];

    const blocks = blocksForReject(suggestion, main, {
      removedBlocks: ["a", "b"],
      newBlocks: [],
    });

    expect(idsIn(blocks)).toEqual(["a", "b", "c"]);
  });

  it("takes the new blocks of the area out, and keeps a new block of a different area", () => {
    const main = [block("a"), block("b")];
    const suggestion = [block("a"), block("new"), block("other")];

    const blocks = blocksForReject(suggestion, main, {
      removedBlocks: ["b"],
      newBlocks: ["new"],
    });

    expect(idsIn(blocks)).toEqual(["a", "b", "other"]);
  });

  it("takes a new block of the area out of the child blocks of a block that stays", () => {
    // In the block `a`, the agent removed `b` and added `new`.
    const main = [block("a", [block("b")])];
    const suggestion = [block("a", [block("new")])];

    const blocks = blocksForReject(suggestion, main, {
      removedBlocks: ["b"],
      newBlocks: ["new"],
    });

    expect(idsIn(blocks)).toEqual([["a", ["b"]]]);
  });

  it("puts a copy after a new block of a different area that the main document does not have", () => {
    const main = [block("a"), block("b"), block("c")];
    const suggestion = [block("a"), block("c"), block("other")];

    const blocks = blocksForReject(suggestion, main, {
      removedBlocks: ["b"],
      newBlocks: [],
    });

    expect(idsIn(blocks)).toEqual(["a", "b", "c", "other"]);
  });

  it("puts a copy into the block that has the removed block in the main document, with the child blocks of the copy", () => {
    const main = [block("a", [block("b", [block("c")]), block("d")])];
    const suggestion = [block("a", [block("d")])];

    const blocks = blocksForReject(suggestion, main, {
      removedBlocks: ["b"],
      newBlocks: [],
    });

    expect(idsIn(blocks)).toEqual([["a", [["b", ["c"]], "d"]]]);
  });

  it("keeps the ID of a block whose new block in the area has the same ID: a change of a block type", () => {
    const main = [{ ...block("a"), type: "heading" }, block("b")];
    const suggestion = [block("a"), block("b")];

    const blocks = blocksForReject(suggestion, main, {
      removedBlocks: ["a"],
      newBlocks: ["a"],
    });

    expect(blocks.map(({ id, type }) => [id, type])).toEqual([
      ["a", "heading"],
      ["b", "paragraph"],
    ]);
  });

  it("gives a copy no ID if the suggestion document has that ID at a different place: a block that the agent moved", () => {
    const main = [block("a"), block("b", [block("c")])];
    // The new place of the block is a different area.
    const suggestion = [block("b", [block("c")]), block("a")];

    const blocks = blocksForReject(suggestion, main, {
      removedBlocks: ["b"],
      newBlocks: [],
    });

    expect(idsIn(blocks)).toEqual([
      ["b", ["c"]],
      "a",
      [undefined, [undefined]],
    ]);
  });

  it("throws if the main document does not have a removed block of the area", () => {
    expect(() =>
      blocksForReject([block("a")], [block("a")], {
        removedBlocks: ["b"],
        newBlocks: [],
      }),
    ).toThrow("A removed block of the area is not in the main document");
  });
});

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
