import { BlockNoteEditor } from "@blocknote/core";
import {
  type BlockOperation,
  computeOperations,
} from "@blocknote/xl-ai/text-lens";
import { describe, expect } from "vite-plus/test";

import {
  operationsForTexts,
  testDocument,
  textsOf,
  valid,
} from "../testUtil.js";
import {
  applyStep,
  createProposal,
  proposalDocument,
  withBatch,
} from "./proposal.js";
import type { Batch } from "./types.js";

// The proposal as data, without an agent: the tests make the operations of
// a batch with a JSON write of the lens. The tests of a run of the agent on
// a proposal are in `target.browser.test.ts`.

/** A headless editor with the test document, and the default schema. */
function testEditor() {
  return BlockNoteEditor.create({
    initialContent: testDocument,
    trailingBlock: false,
  });
}

/** A batch of a tool call with these operations. */
function batch(toolCallId: string, operations: BlockOperation[]): Batch {
  return {
    source: { type: "tool-call", toolCallId, reason: "A reason." },
    operations,
  };
}

describe("a proposal", () => {
  it("starts with a copy of the list of blocks, and has no batches", () => {
    const origin = testEditor().document;

    const proposal = createProposal(origin);

    expect(proposal).toEqual({ origin, batches: [] });
    expect(proposal.origin).not.toBe(origin);
  });

  it("gets a batch without a change of the proposal before it", () => {
    const proposal = createProposal(testEditor().document);
    const first = batch("call-1", []);

    const next = withBatch(proposal, first);

    expect(next.batches).toEqual([first]);
    expect(proposal.batches).toEqual([]);
  });
});

describe("proposalDocument", () => {
  it("gives the origin with the operations of each batch, in sequence", () => {
    const editor = testEditor();
    const { schema } = editor;
    let proposal = createProposal(editor.document);
    // The second batch is for the document after the first batch.
    const first = applyStep(
      editor,
      operationsForTexts(editor, ["A", "First paragraph.", "C"]),
    );
    const second = operationsForTexts(editor, ["A", "B", "C"]);
    proposal = withBatch(proposal, batch("call-1", first));
    proposal = withBatch(proposal, batch("call-2", second));

    expect(textsOf(proposalDocument(schema, proposal).document)).toEqual([
      "A",
      "B",
      "C",
    ]);
    // The document as it was after the first tool call: the proposal with
    // only its first batch.
    const afterFirst = { ...proposal, batches: proposal.batches.slice(0, 1) };
    expect(textsOf(proposalDocument(schema, afterFirst).document)).toEqual([
      "A",
      "First paragraph.",
      "C",
    ]);
    // The origin does not change.
    expect(textsOf(proposal.origin)).toEqual([
      "Title",
      "First paragraph.",
      "Second paragraph.",
    ]);
  });

  it("gives the same document for a proposal that went through JSON", () => {
    const editor = testEditor();
    const operations = valid(
      computeOperations(editor, {
        document: [
          ...editor.document,
          { type: "paragraph", content: "A new block." },
        ],
      }),
    ).operations;
    const proposal = withBatch(
      createProposal(editor.document),
      batch("call-1", operations),
    );

    const stored = JSON.parse(JSON.stringify(proposal));

    // Also the ID of the new block is the same: the insert has it.
    expect(proposalDocument(editor.schema, stored).document).toEqual(
      proposalDocument(editor.schema, proposal).document,
    );
  });
});

describe("applyStep", () => {
  it("applies the operations, and gives them as they are if each new block comes from an insert", () => {
    const editor = testEditor();
    const operations = operationsForTexts(editor, ["A", "B", "C"]);

    expect(applyStep(editor, operations)).toBe(operations);
    expect(textsOf(editor.document)).toEqual(["A", "B", "C"]);
  });

  it("gives operations with the block that the editor added by itself, so that a replay has the same ID", () => {
    // The experimental part of the step (`experimental_batchOperations`).
    const editor = testEditor();
    const before = editor.document;
    // No block stays. The schema needs one block, thus the editor adds an
    // empty paragraph with an ID of its own.
    const operations: BlockOperation[] = before.map((block) => ({
      type: "delete",
      id: block.id,
    }));

    const kept = applyStep(editor, operations);

    const after = editor.document;
    expect(after).toHaveLength(1);
    const proposal = withBatch(createProposal(before), batch("call-1", kept));
    expect(proposalDocument(editor.schema, proposal).document).toEqual(after);
    // With the operations as they are, a replay gives the paragraph a
    // different ID.
    const raw = withBatch(createProposal(before), batch("call-1", operations));
    expect(proposalDocument(editor.schema, raw).document).not.toEqual(after);
  });
});
