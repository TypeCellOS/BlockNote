import type { Block } from "@blocknote/core";
import { describe, expect } from "vite-plus/test";

import { checkCase, startDocument } from "../scenario/testUtil.js";
import { replaced } from "./documents/edits.js";
import { longDocumentScenarios } from "./longDocument.js";

// The checks of the long document cases are hand-written. This test gives
// each check the correct result of its case.

type AnyBlock = Block<any, any, any>;

function withPrefix(block: AnyBlock, prefix: string): AnyBlock {
  const [first, ...rest] = block.content as { text: string }[];
  return {
    ...block,
    content: [{ ...first, text: prefix + first.text }, ...rest],
  } as AnyBlock;
}

/** The headings of level 1 with "1. ", "2. ", … in front of their text. */
function withChapterNumbers(before: AnyBlock[]): AnyBlock[] {
  let chapter = 0;
  return before.map((block) => {
    if (block.type !== "heading" || block.props.level !== 1) {
      return block;
    }
    chapter += 1;
    return withPrefix(block, `${chapter}. `);
  });
}

// The correct result of each case, in the order of `longDocumentScenarios`.
const correct: ((before: AnyBlock[]) => AnyBlock[])[] = [
  (before) => replaced(before, "requirment", "requirement"),
  (before) => [...before.slice(0, 141), ...before.slice(209)],
  (before) => [
    ...before.slice(0, 303),
    ...before.slice(348),
    ...before.slice(303, 348),
  ],
  withChapterNumbers,
  (before) => replaced(before, "useCreateBlockNote", "useBlockNoteEditor"),
  (before) =>
    replaced(
      replaced(
        replaced(
          before,
          "Group related operations",
          "Batch related operations",
        ),
        "single undo/redo operation",
        "single undo operation and one network update",
      ),
      "exist or are invalid",
      "exist or are invalid. Show a clear message to the user",
    ),
];

describe("long document cases", () => {
  it("each case passes on the correct result, with each other block as it was", () => {
    expect(correct.length).toBe(longDocumentScenarios.length);
    for (const [index, scenario] of longDocumentScenarios.entries()) {
      const result = checkCase(
        scenario,
        correct[index](startDocument(scenario)),
      );
      expect(
        result.requirements.filter((entry) => !entry.pass),
        scenario.name,
      ).toEqual([]);
      expect(result.preserved, scenario.name).toBe(1);
    }
  });

  it("the document has 392 blocks and seven chapters", () => {
    const document = startDocument(longDocumentScenarios[1]);
    expect(document.length).toBe(392);
    expect(
      document.filter(
        (block) => block.type === "heading" && block.props.level === 1,
      ).length,
    ).toBe(7);
  });
});
