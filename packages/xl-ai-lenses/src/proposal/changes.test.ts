import { BlockNoteEditor, type PartialBlock } from "@blocknote/core";
import {
  type BlockOperation,
  computeOperations,
} from "@blocknote/xl-ai/text-lens";
import { describe, expect } from "vite-plus/test";

import { operationsForTexts, testDocument, valid } from "../testUtil.js";
import { operationsTo, proposalChanges } from "./changes.js";
import {
  applyStep,
  createProposal,
  createProposalEditor,
  withEntry,
} from "./proposal.js";

// The changes of a proposal to the document of an editor.

type Change = (
  proposalEditor: BlockNoteEditor<any, any, any>,
) => BlockOperation[];

/**
 * An editor with the test document, and a proposal with an entry for each
 * change, as the tool calls of a run make them: a change gives the
 * operations for the proposal document after the entries before it.
 */
function editorWithEntries(changes: Change[]) {
  const editor = BlockNoteEditor.create({
    initialContent: testDocument,
    trailingBlock: false,
  });
  let proposal = createProposal(editor.document);
  const proposalEditor = createProposalEditor(editor.schema, proposal);
  changes.forEach((change, index) => {
    proposal = withEntry(proposal, {
      type: "tool-call",
      toolCallId: `call-${index + 1}`,
      reason: "",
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
    const { editor, proposal } = editorWithEntries([
      (proposalEditor) =>
        operationsForTexts(proposalEditor, ["A", "First paragraph.", "C"]),
    ]);

    const operations = proposalChanges(editor, proposal);

    expect(summary(operations)).toEqual(["update title", "update p2"]);
  });

  it("gives one insert with the last text, for a block that an entry adds and a later entry changes", () => {
    const { editor, proposal } = editorWithEntries([
      changeTo([...testDocument, added]),
      changeTo([...testDocument, paragraph("new", "Changed.")]),
    ]);

    const operations = proposalChanges(editor, proposal);

    expect(summary(operations)).toEqual(["insert new"]);
    expect(operations[0]).toMatchObject({
      block: { content: [{ text: "Changed." }] },
    });
  });

  it("gives one update with the last text, for a block that two entries change", () => {
    const { editor, proposal } = editorWithEntries([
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
      "a text that a later entry changes back",
      [title, paragraph("p1", "Changed."), second],
    ],
    ["a block that a later entry removes", [...testDocument, added]],
    ["a block that a later entry moves back", [first, title, second]],
  ])("gives no operation for %s", (_, changed) => {
    const { editor, proposal } = editorWithEntries([
      changeTo(changed),
      changeTo(testDocument),
    ]);

    expect(proposalChanges(editor, proposal)).toEqual([]);
  });
});

describe("operationsTo", () => {
  it("gives the operations that change the document into a different document", () => {
    const { editor } = editorWithEntries([]);
    const [heading, one, two] = editor.document;

    const operations = operationsTo(editor, [heading, two, one]);

    expect(operations).toEqual([
      { type: "move", id: "p1", reference: "p2", placement: "after" },
    ]);
  });
});
