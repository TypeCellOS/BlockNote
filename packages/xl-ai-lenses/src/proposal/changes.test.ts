import { BlockNoteEditor, type PartialBlock } from "@blocknote/core";
import {
  type BlockOperation,
  computeOperations,
} from "@blocknote/xl-ai/text-lens";
import { describe, expect } from "vite-plus/test";

import { operationsForTexts, testDocument, valid } from "../testUtil.js";
import { proposalChanges } from "./changes.js";
import {
  applyStep,
  createProposal,
  proposalDocument,
  withBatch,
} from "./proposal.js";

// The changes of a proposal to the document of an editor.

type Change = (
  proposalEditor: BlockNoteEditor<any, any, any>,
) => BlockOperation[];

/**
 * An editor with the test document, and a proposal with a batch for each
 * change, as the tool calls of a run make them: a change gives the
 * operations for the proposal document after the batches before it.
 */
function editorWithBatches(changes: Change[]) {
  const editor = BlockNoteEditor.create({
    initialContent: testDocument,
    trailingBlock: false,
  });
  let proposal = createProposal(editor.document);
  const proposalEditor = proposalDocument(editor.schema, proposal);
  changes.forEach((change, index) => {
    proposal = withBatch(proposal, {
      source: {
        type: "tool-call",
        toolCallId: `call-${index + 1}`,
        reason: "",
      },
      operations: applyStep(proposalEditor, change(proposalEditor)),
    });
  });
  return { editor, proposal };
}

/** The change that makes the proposal document these blocks. */
function changeTo(blocks: PartialBlock[]): Change {
  return (proposalEditor) =>
    valid(computeOperations(proposalEditor, { document: blocks })).operations;
}

/** A paragraph with an ID and a text. */
function paragraph(id: string, text: string): PartialBlock {
  return { id, type: "paragraph", content: text };
}

const [title, first, second] = testDocument;
const added = paragraph("new", "New.");

/** The type and the block of each operation. */
function summary(operations: BlockOperation[]): string[] {
  return operations.map((operation) =>
    operation.type === "insert"
      ? `insert ${operation.block.id}`
      : `${operation.type} ${operation.id}`,
  );
}

describe("proposalChanges", () => {
  it("gives the operations that change the document into the proposal document", () => {
    const { editor, proposal } = editorWithBatches([
      (proposalEditor) =>
        operationsForTexts(proposalEditor, ["A", "First paragraph.", "C"]),
    ]);

    const operations = proposalChanges(editor, proposal);

    expect(summary(operations)).toEqual(["update title", "update p2"]);
  });

  it("gives one insert with the last text, for a block that a batch adds and a later batch changes", () => {
    const { editor, proposal } = editorWithBatches([
      changeTo([...testDocument, added]),
      changeTo([...testDocument, paragraph("new", "Changed.")]),
    ]);

    const operations = proposalChanges(editor, proposal);

    expect(summary(operations)).toEqual(["insert new"]);
    expect(operations[0]).toMatchObject({
      block: { content: [{ text: "Changed." }] },
    });
  });

  it("gives one update with the last text, for a block that two batches change", () => {
    const { editor, proposal } = editorWithBatches([
      changeTo([title, paragraph("p1", "Changed once."), second]),
      changeTo([title, paragraph("p1", "Changed twice."), second]),
    ]);

    const operations = proposalChanges(editor, proposal);

    expect(summary(operations)).toEqual(["update p1"]);
    expect(operations[0]).toMatchObject({
      update: { content: [{ text: "Changed twice." }] },
    });
  });

  it.each([
    [
      "a text that a later batch changes back",
      [title, paragraph("p1", "Changed."), second],
    ],
    ["a block that a later batch removes", [...testDocument, added]],
    ["a block that a later batch moves back", [first, title, second]],
  ])("gives no operation for %s", (_, changed) => {
    const { editor, proposal } = editorWithBatches([
      changeTo(changed),
      changeTo(testDocument),
    ]);

    expect(proposalChanges(editor, proposal)).toEqual([]);
  });

  it("throws if the document is not the origin of the proposal", () => {
    const { editor, proposal } = editorWithBatches([
      changeTo([...testDocument, added]),
    ]);
    editor.updateBlock("p1", { content: "A user changed this." });

    expect(() => proposalChanges(editor, proposal)).toThrow(
      "The document is not the origin of the proposal",
    );
  });
});
