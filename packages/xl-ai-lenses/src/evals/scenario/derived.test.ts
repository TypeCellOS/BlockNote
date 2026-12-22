import { BlockNoteEditor, type PartialBlock } from "@blocknote/core";
import { describe, expect } from "vite-plus/test";

import {
  derivedScenario,
  expectedDocument,
  type DerivedCase,
} from "./derived.js";

type Document = PartialBlock<any, any, any>[];

const document: Document = [
  { id: "a", type: "paragraph", content: "Hello wrld" },
  { id: "b", type: "paragraph", content: "Bye" },
];

const base = {
  name: "fix the spelling",
  tags: ["update"],
  source: "test",
  document,
  prompt: "Fix the spelling.",
};

const asData: DerivedCase = {
  ...base,
  expected: [
    { id: "a", type: "paragraph", content: "Hello world" },
    { id: "b", type: "paragraph", content: "Bye" },
  ],
};

const asEdit: DerivedCase = {
  ...base,
  expected: (editor) => editor.updateBlock("a", { content: "Hello world" }),
};

function load(blocks: Document) {
  return BlockNoteEditor.create({
    initialContent: blocks,
    trailingBlock: false,
  }).document;
}

function check(derived: DerivedCase, after: Document) {
  return derivedScenario(derived).check({
    before: load(derived.document),
    after: load(after),
    requests: [],
  });
}

describe("a case with an expected document", () => {
  it("the expected document as data and as an edit are the same document", () => {
    expect(expectedDocument(asData)).toEqual(expectedDocument(asEdit));
  });

  it("passes on the expected document and fails on the document without a change", () => {
    expect(check(asData, asData.expected as Document).pass).toBe(true);
    expect(check(asData, document).pass).toBe(false);
  });

  it("a new block with a different ID is equal to the expected block", () => {
    const result = check(asData, [
      { id: "new", type: "paragraph", content: "Hello world" },
      { id: "b", type: "paragraph", content: "Bye" },
    ]);
    // The text is correct, but the block `a` is gone: the IDs of the blocks
    // that stay are a part of the preservation check, not of the comparison.
    expect(result.requirements).toContainEqual(
      expect.objectContaining({
        detail: "the document is equal to the expected document",
        pass: true,
      }),
    );
  });

  it("fails if a block outside the change is different", () => {
    const result = check(asData, [
      { id: "a", type: "paragraph", content: "Hello world" },
      { id: "b", type: "paragraph", content: "Goodbye" },
    ]);
    expect(result.pass).toBe(false);
    expect(result.preserved).toBeLessThan(1);
  });

  it("a case that only moves blocks passes on the expected order and fails on the order before", () => {
    const moved: DerivedCase = {
      ...base,
      name: "swap",
      prompt: "Put the second paragraph first.",
      expected: [document[1], document[0]],
    };
    expect(check(moved, [document[1], document[0]]).pass).toBe(true);
    expect(check(moved, document).pass).toBe(false);
  });
});
