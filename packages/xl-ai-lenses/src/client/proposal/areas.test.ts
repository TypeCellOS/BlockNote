import type { PartialBlock } from "@blocknote/core";
import type { Transaction } from "prosemirror-state";
import { describe, expect } from "vite-plus/test";

import { suggestionsOf } from "../../testUtil.js";
import { lastBlockOfEachArea, numberAreas } from "./areas.js";
import {
  blockOf,
  markBlock,
  markBlockContent,
  markText,
  transactionFor,
} from "../../testUtilMarks.js";

// The areas of a display, without the suggestion transform: each test puts
// suggestion marks with the ID 0 on the text and the blocks of a document.
// Then `numberAreas` gives each mark the number of its area.

/** A block with a child block, and a block after it. */
const nested: PartialBlock[] = [
  {
    id: "parent",
    type: "paragraph",
    content: "Parent",
    children: [{ id: "child", type: "paragraph", content: "Child" }],
  },
  { id: "next", type: "paragraph", content: "Next" },
];

/** A table with an empty cell in its first row. */
const table: PartialBlock[] = [
  {
    id: "table",
    type: "table",
    content: {
      type: "tableContent",
      rows: [{ cells: ["A", "B", "", "C"] }, { cells: ["D", "E", "F", "G"] }],
    },
  } as PartialBlock,
];

/**
 * Puts the display of a move of the block to the start of the document: the
 * old place has a removal, and the new place is a copy with an insertion.
 */
function moveToStart(tr: Transaction, id: string) {
  const { node, posBeforeNode } = blockOf(tr.doc, id);
  const { deletion, insertion } = tr.doc.type.schema.marks;
  tr.addNodeMark(posBeforeNode, deletion.create({ id: 0 }));
  // Position 1 is the start of the block group of the document.
  tr.insert(1, node.mark([insertion.create({ id: 0 })]));
}

/** The "modification" mark of a new alignment of a block. */
const newAlignment = {
  id: 0,
  type: "attr",
  attrName: "textAlignment",
  previousValue: "left",
  newValue: "center",
};

describe("numberAreas", () => {
  it("numbers the areas 1, 2 and so on, in the sequence of the document", () => {
    const tr = transactionFor();
    markText(tr, "Second", "insertion");
    markText(tr, "Title", "deletion");

    numberAreas(tr);

    expect(suggestionsOf(tr.doc)).toEqual([
      "deletion 1: Title",
      "insertion 2: Second",
    ]);
  });

  it("gives one area to marks with only the boundary of a block between them", () => {
    const tr = transactionFor();
    markText(tr, "Title", "deletion");
    markText(tr, "First", "insertion");

    numberAreas(tr);

    expect(suggestionsOf(tr.doc)).toEqual([
      "deletion 1: Title",
      "insertion 1: First",
    ]);
  });

  it("gives one area to marks that touch", () => {
    const tr = transactionFor();
    markText(tr, "Fi", "deletion");
    markText(tr, "rst", "insertion");

    numberAreas(tr);

    expect(suggestionsOf(tr.doc)).toEqual([
      "deletion 1: Fi",
      "insertion 1: rst",
    ]);
  });

  it("gives two areas to marks in one block with unchanged text between them", () => {
    const tr = transactionFor();
    markText(tr, "Fi", "insertion");
    markText(tr, "st", "deletion");

    numberAreas(tr);

    expect(suggestionsOf(tr.doc)).toEqual([
      "insertion 1: Fi",
      "deletion 2: st",
    ]);
  });

  it("gives two areas to marks with an unchanged empty block between them", () => {
    const tr = transactionFor([
      { id: "a", type: "paragraph", content: "A" },
      { id: "empty", type: "paragraph" },
      { id: "b", type: "paragraph", content: "B" },
    ]);
    markText(tr, "A", "insertion");
    markText(tr, "B", "insertion");

    numberAreas(tr);

    expect(suggestionsOf(tr.doc)).toEqual(["insertion 1: A", "insertion 2: B"]);
  });

  it("gives two areas to marks with an unchanged block without content between them (an image)", () => {
    const tr = transactionFor([
      { id: "a", type: "paragraph", content: "A" },
      {
        id: "image",
        type: "image",
        props: { url: "https://example.com/a.png" },
      },
      { id: "b", type: "paragraph", content: "B" },
    ]);
    markText(tr, "A", "insertion");
    markText(tr, "B", "insertion");

    numberAreas(tr);

    expect(suggestionsOf(tr.doc)).toEqual(["insertion 1: A", "insertion 2: B"]);
  });

  it("gives two areas to marks with unchanged text at the start of the next block between them", () => {
    const tr = transactionFor();
    markText(tr, "Title", "deletion");
    // "F" of "First paragraph." is unchanged.
    markText(tr, "irst", "insertion");

    numberAreas(tr);

    expect(suggestionsOf(tr.doc)).toEqual([
      "deletion 1: Title",
      "insertion 2: irst",
    ]);
  });

  it("gives two areas to marks with an unchanged line break between them", () => {
    const tr = transactionFor([
      { id: "a", type: "paragraph", content: "One\nTwo" },
    ]);
    markText(tr, "One", "insertion");
    markText(tr, "Two", "insertion");

    numberAreas(tr);

    expect(suggestionsOf(tr.doc)).toEqual([
      "insertion 1: One",
      "insertion 2: Two",
    ]);
  });

  it("gives one area to the end of a block and the start of its first child block", () => {
    const tr = transactionFor(nested);
    markText(tr, "Parent", "insertion");
    markText(tr, "Child", "insertion");

    numberAreas(tr);

    expect(suggestionsOf(tr.doc)).toEqual([
      "insertion 1: Parent",
      "insertion 1: Child",
    ]);
  });

  it("gives one area to the end of a child block and the start of the block after its parent", () => {
    const tr = transactionFor(nested);
    markText(tr, "Child", "insertion");
    markText(tr, "Next", "insertion");

    numberAreas(tr);

    expect(suggestionsOf(tr.doc)).toEqual([
      "insertion 1: Child",
      "insertion 1: Next",
    ]);
  });

  it("gives two areas to marks with an unchanged child block between them", () => {
    const tr = transactionFor(nested);
    markText(tr, "Parent", "insertion");
    markText(tr, "Next", "insertion");

    numberAreas(tr);

    expect(suggestionsOf(tr.doc)).toEqual([
      "insertion 1: Parent",
      "insertion 2: Next",
    ]);
  });

  it("gives one area to changes in cells next to each other, also over the end of a row", () => {
    const tr = transactionFor(table);
    markText(tr, "A", "insertion");
    markText(tr, "B", "insertion");
    markText(tr, "C", "insertion");
    markText(tr, "D", "insertion");

    numberAreas(tr);

    // The empty cell between "B" and "C" is unchanged content.
    expect(suggestionsOf(tr.doc)).toEqual([
      "insertion 1: A",
      "insertion 1: B",
      "insertion 2: C",
      "insertion 2: D",
    ]);
  });

  it("gives one area to a change at the end of a block and a changed attribute of the next block", () => {
    const tr = transactionFor();
    markText(tr, "Title", "deletion");
    markBlockContent(tr, "p1", newAlignment);

    numberAreas(tr);

    expect(suggestionsOf(tr.doc)).toEqual([
      "deletion 1: Title",
      "block modification 1: First paragraph.",
    ]);
  });

  it("gives one area to a changed attribute of a block and the changes in its text", () => {
    const tr = transactionFor();
    markBlockContent(tr, "p1", newAlignment);
    markText(tr, "Fi", "insertion");
    markText(tr, "st", "deletion");

    numberAreas(tr);

    expect(suggestionsOf(tr.doc)).toEqual([
      "block modification 1: First paragraph.",
      "insertion 1: Fi",
      "deletion 1: st",
    ]);
  });

  it("gives the next number to the next area after a changed block with changes in its text", () => {
    const tr = transactionFor();
    markBlockContent(tr, "p1", newAlignment);
    markText(tr, "Fi", "insertion");
    markText(tr, "st", "deletion");
    // "Se" of "Second paragraph." is unchanged.
    markText(tr, "cond", "insertion");

    numberAreas(tr);

    expect(suggestionsOf(tr.doc)).toEqual([
      "block modification 1: First paragraph.",
      "insertion 1: Fi",
      "deletion 1: st",
      "insertion 2: cond",
    ]);
  });

  it("gives one area to a removed block and a change at the start of the next block", () => {
    const tr = transactionFor();
    markBlock(tr, "p1", "deletion");
    markText(tr, "Second", "insertion");

    numberAreas(tr);

    expect(suggestionsOf(tr.doc)).toEqual([
      "block deletion 1: First paragraph.",
      "insertion 1: Second",
    ]);
  });

  it("gives one area to a changed block and the changes in its text, and replaces the mark of the block", () => {
    const tr = transactionFor();
    markBlock(tr, "p1", "modification", {
      type: "attr",
      attrName: "textColor",
      previousValue: "default",
      newValue: "red",
    });
    markText(tr, "Fi", "insertion");
    markText(tr, "st", "deletion");

    numberAreas(tr);

    // One entry for the block: a second "modification" mark would be a
    // second entry.
    expect(suggestionsOf(tr.doc)).toEqual([
      "block modification 1: First paragraph.",
      "insertion 1: Fi",
      "deletion 1: st",
    ]);
  });

  it("gives the two places of a moved block an area each", () => {
    const tr = transactionFor();
    moveToStart(tr, "p2");
    markText(tr, "First", "deletion");

    numberAreas(tr);

    expect(suggestionsOf(tr.doc)).toEqual([
      "block insertion 1: Second paragraph.",
      "deletion 2: First",
      "block deletion 3: Second paragraph.",
    ]);
  });

  it("joins each place of a moved block with the changes next to it, and not with the changes at its other place", () => {
    const tr = transactionFor([
      { id: "a", type: "paragraph", content: "Alpha" },
      { id: "b", type: "paragraph", content: "Bravo" },
      { id: "c", type: "paragraph", content: "Charlie" },
      { id: "d", type: "paragraph", content: "Delta" },
      { id: "e", type: "paragraph", content: "Echo" },
    ]);
    moveToStart(tr, "d");
    markText(tr, "Alpha", "insertion");
    markText(tr, "Charlie", "deletion");
    markText(tr, "Echo", "insertion");

    numberAreas(tr);

    expect(suggestionsOf(tr.doc)).toEqual([
      "block insertion 1: Delta",
      "insertion 1: Alpha",
      "deletion 2: Charlie",
      "block deletion 2: Delta",
      "insertion 2: Echo",
    ]);
  });
});

describe("lastBlockOfEachArea", () => {
  it("gives each area its last block, in the sequence of the document", () => {
    const tr = transactionFor();
    // One area in the title and the first paragraph, one in the second.
    markText(tr, "Title", "deletion");
    markText(tr, "First", "insertion");
    markText(tr, "Second", "insertion");
    numberAreas(tr);

    const lastBlockOf = lastBlockOfEachArea(tr.doc);

    expect([lastBlockOf(1), lastBlockOf(2)]).toEqual(["p1", "p2"]);
  });

  it("gives the marked block itself, also if it has a child block", () => {
    const tr = transactionFor(nested);
    markBlock(tr, "parent", "insertion");
    numberAreas(tr);

    expect(lastBlockOfEachArea(tr.doc)(1)).toBe("parent");
  });

  it("gives the block that has a marked text: a child block", () => {
    const tr = transactionFor(nested);
    markText(tr, "Child", "insertion");
    numberAreas(tr);

    expect(lastBlockOfEachArea(tr.doc)(1)).toBe("child");
  });

  it("gives the block of a marked content node", () => {
    const tr = transactionFor();
    markBlockContent(tr, "p1", newAlignment);
    numberAreas(tr);

    expect(lastBlockOfEachArea(tr.doc)(1)).toBe("p1");
  });

  it("throws for a number that is not an area of the document", () => {
    const tr = transactionFor();
    markText(tr, "Title", "deletion");
    numberAreas(tr);

    expect(() => lastBlockOfEachArea(tr.doc)(2)).toThrow(
      "The document has no area 2",
    );
  });
});
