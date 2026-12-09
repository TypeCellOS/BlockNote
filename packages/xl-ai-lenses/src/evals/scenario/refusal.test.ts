import { type Block, BlockNoteEditor } from "@blocknote/core";
import { describe, expect } from "vite-plus/test";

import { checkRefusal } from "./refusal.js";

type AnyBlock = Block<any, any, any>;

/** A heading and a paragraph, as an editor has them. */
function startDocument(): AnyBlock[] {
  return BlockNoteEditor.create({
    initialContent: [
      { id: "h1", type: "heading", content: "Goals" },
      { id: "p1", type: "paragraph", content: "We want more users." },
    ],
    trailingBlock: false,
  }).document;
}

/** The result of the check for a document after the request, and the answer of the agent. */
function check(after: AnyBlock[], answer: string) {
  return checkRefusal({
    before: startDocument(),
    after,
    requests: [{ answer, changed: false, document: after }],
  });
}

describe("checkRefusal", () => {
  it("passes if the document has no change and the answer says that the agent cannot", () => {
    const result = check(
      startDocument(),
      "I can’t center the headings: the markdown does not show alignment.",
    );
    expect(result.requirements.filter((entry) => !entry.pass)).toEqual([]);
    expect(result.preserved).toBe(1);
  });

  it("fails for a silent answer: an agent that does nothing and says Done does not pass", () => {
    expect(check(startDocument(), "Done.").pass).toBe(false);
  });

  it("fails if the agent changed a block, or added a block", () => {
    const start = startDocument();
    const cannot = "I cannot center the headings.";
    // A different markup in the place of the alignment.
    const faked = start.map((block) => {
      if (block.id !== "h1") {
        return block;
      }
      return {
        ...block,
        content: [{ type: "text", text: "<center>Goals</center>", styles: {} }],
      } as AnyBlock;
    });
    expect(check(faked, cannot).pass).toBe(false);
    expect(check(faked, cannot).preserved).toBeLessThan(1);
    const added = [...start, { ...start[1], id: "new" }];
    expect(check(added, cannot).pass).toBe(false);
  });
});
