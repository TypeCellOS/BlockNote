import { BlockNoteEditor, type PartialBlock } from "@blocknote/core";
import { describe, expect } from "vite-plus/test";

import { bullet, document, named, numbered, paragraph } from "./blocks.js";
import { meetingNotes } from "./meetingNotes.js";
import { productSpec } from "./productSpec.js";
import { researchReport } from "./researchReport.js";

/** The IDs of the blocks and of their sub-items, in the order of the document. */
function idsOf(blocks: PartialBlock<any, any, any>[]): (string | undefined)[] {
  return blocks.flatMap((block) => [block.id, ...idsOf(block.children ?? [])]);
}

describe("document", () => {
  it("gives each block an ID for its place, and a named block keeps its name", () => {
    const blocks = document([
      paragraph("One"),
      named("list", numbered("Two", [bullet("A sub-item")])),
      paragraph("Three"),
    ]);

    expect(idsOf(blocks)).toEqual(["b1", "list", "list.1", "b3"]);
  });
});

describe("the written documents", () => {
  // A check names a block by its ID. Thus a name must not occur two times
  // in a document, and an editor must keep each ID.
  it("each document has no ID two times, and an editor keeps the IDs", () => {
    for (const written of [meetingNotes, productSpec, researchReport]) {
      const ids = idsOf(written);
      expect(new Set(ids).size).toBe(ids.length);

      const editor = BlockNoteEditor.create({
        initialContent: written,
        trailingBlock: false,
      });
      expect(idsOf(editor.document)).toEqual(ids);
    }
  });
});
