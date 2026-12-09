import { BlockNoteEditor, type PartialBlock } from "@blocknote/core";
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
  applyToolCall,
  createProposal,
  createProposalEditor,
  documentsOfOpenReview,
  forkPoint,
  withEntry,
} from "./proposal.js";
import type { Entry, Proposal } from "./types.js";

// The proposal as data, without an agent: the tests make the operations of
// an entry with a JSON write of the lens. The tests of a run of the agent on
// a proposal are in `target.browser.test.ts`.

/** A headless editor with the test document, and the default schema. */
function testEditor() {
  return BlockNoteEditor.create({
    initialContent: testDocument,
    trailingBlock: false,
  });
}

/** An entry of a tool call with these operations. */
function entry(toolCallId: string, operations: BlockOperation[]): Entry {
  return {
    type: "tool-call",
    toolCallId,
    reason: "A reason.",
    operations,
  };
}

describe("a proposal", () => {
  it("starts with a copy of the list of blocks, and has no entries", () => {
    const origin = testEditor().document;

    const proposal = createProposal(origin);

    expect(proposal).toEqual({ origin, entries: [] });
    expect(proposal.origin).not.toBe(origin);
  });

  it("gets an entry without a change of the proposal before it", () => {
    const proposal = createProposal(testEditor().document);
    const first = entry("call-1", []);

    const next = withEntry(proposal, first);

    expect(next.entries).toEqual([first]);
    expect(proposal.entries).toEqual([]);
  });
});

describe("createProposalEditor", () => {
  it("gives the origin with the operations of each entry, in sequence", () => {
    const editor = testEditor();
    const { schema } = editor;
    let proposal = createProposal(editor.document);
    // The second entry is for the document after the first entry.
    const first = applyStep(
      editor,
      operationsForTexts(editor, ["A", "First paragraph.", "C"]),
    );
    const second = operationsForTexts(editor, ["A", "B", "C"]);
    proposal = withEntry(proposal, entry("call-1", first));
    proposal = withEntry(proposal, entry("call-2", second));

    expect(textsOf(createProposalEditor(schema, proposal).document)).toEqual([
      "A",
      "B",
      "C",
    ]);
    // The document as it was after the first tool call: the proposal with
    // only its first entry.
    const afterFirst = { ...proposal, entries: proposal.entries.slice(0, 1) };
    expect(textsOf(createProposalEditor(schema, afterFirst).document)).toEqual([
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
    const proposal = withEntry(
      createProposal(editor.document),
      entry("call-1", operations),
    );

    const stored = JSON.parse(JSON.stringify(proposal));

    // Also the ID of the new block is the same: the insert has it.
    expect(createProposalEditor(editor.schema, stored).document).toEqual(
      createProposalEditor(editor.schema, proposal).document,
    );
  });
});

describe("a kept proposal of an older version", () => {
  it("throws for an entry of a kind that the log does not have: the entry of a request", () => {
    const editor = testEditor();
    // The proposal as an app kept it before 7 December 2026: JSON, with an
    // entry for the start of each request of a chat.
    const kept = JSON.parse(
      JSON.stringify({
        origin: editor.document,
        entries: [{ type: "request", messageId: "message-1" }],
      }),
    ) as Proposal;

    expect(() => createProposalEditor(editor.schema, kept)).toThrow(
      "Unreachable case",
    );
    expect(() => forkPoint(editor.schema, kept)).toThrow("Unreachable case");
  });
});

describe("the two documents of a proposal", () => {
  /**
   * A proposal with a tool call that changes the title and
   * the last paragraph. Then the user rejects the change of the title, and
   * an accept adds a block to the document of the app.
   */
  function reviewedProposal() {
    const origin = testEditor().document;
    // The operations of a tool call and of a reject are for the proposal
    // document. Those of an accept are for the document of the app.
    const agent = testEditor();
    const toolCall = applyStep(
      agent,
      operationsForTexts(agent, ["A", "First paragraph.", "C"]),
    );
    const reject = applyStep(
      agent,
      operationsForTexts(agent, ["Title", "First paragraph.", "C"]),
    );
    // An accept can give the document a block that the proposal document
    // does not have: the copy of a moved block.
    const app = testEditor();
    const withCopy = [
      ...app.document,
      { id: "copy", type: "paragraph" as const, content: "A copy." },
    ];
    const accept = applyStep(
      app,
      valid(computeOperations(app, { document: withCopy })).operations,
    );
    const proposal: Proposal = {
      origin,
      entries: [
        entry("call-1", toolCall),
        { type: "reject", operations: reject },
        { type: "accept", operations: accept },
      ],
    };
    return { schema: agent.schema, proposal };
  }

  it("gives the proposal document: the tool calls and the rejects, not the accepts", () => {
    const { schema, proposal } = reviewedProposal();

    expect(textsOf(createProposalEditor(schema, proposal).document)).toEqual([
      "Title",
      "First paragraph.",
      "C",
    ]);
    // Without the reject, the proposal document has the two changes.
    const beforeReject = { ...proposal, entries: proposal.entries.slice(0, 1) };
    expect(
      textsOf(createProposalEditor(schema, beforeReject).document),
    ).toEqual(["A", "First paragraph.", "C"]);
  });

  it("gives the fork point: the origin with each accept, not the tool calls and the rejects", () => {
    const { schema, proposal } = reviewedProposal();

    expect(textsOf(forkPoint(schema, proposal))).toEqual([
      "Title",
      "First paragraph.",
      "Second paragraph.",
      "A copy.",
    ]);
    const beforeAccept = { ...proposal, entries: proposal.entries.slice(0, 2) };
    expect(forkPoint(schema, beforeAccept)).toEqual(proposal.origin);
  });
});

describe("the two documents of a proposal with more than one review", () => {
  it("gives the two documents a change of the document between two reviews", () => {
    const origin = testEditor().document;
    // The first review: a tool call changes the title, and the user accepts
    // it. Then the user changes the first paragraph. Then a tool call of
    // the second review changes the last paragraph.
    const agent = testEditor();
    const app = testEditor();
    const title = ["A", "First paragraph.", "Second paragraph."];
    const toolCall = applyStep(agent, operationsForTexts(agent, title));
    const accept = applyStep(app, operationsForTexts(app, title));
    const edit = ["A", "B", "Second paragraph."];
    const outsideChange = applyStep(agent, operationsForTexts(agent, edit));
    const later = applyStep(agent, operationsForTexts(agent, ["A", "B", "C"]));
    const proposal: Proposal = {
      origin,
      entries: [
        entry("call-1", toolCall),
        { type: "accept", operations: accept },
        { type: "review-end" },
        { type: "outside-change", operations: outsideChange },
        entry("call-2", later),
      ],
    };

    expect(
      textsOf(createProposalEditor(agent.schema, proposal).document),
    ).toEqual(["A", "B", "C"]);
    expect(textsOf(forkPoint(agent.schema, proposal))).toEqual(edit);
  });
});

describe("documentsOfOpenReview", () => {
  /** The kind of each item, with the texts of its fork point and of its proposal document. */
  function momentsOf(proposal: Proposal) {
    const moments = [];
    const { schema } = testEditor();
    // Each item has the same two editors: read them before the next item.
    for (const moment of documentsOfOpenReview(schema, proposal)) {
      moments.push([
        moment.entry.type,
        textsOf(moment.forkPoint.document).join(" | "),
        textsOf(moment.proposalDocument.document).join(" | "),
      ]);
    }
    return moments;
  }

  it("gives the two documents after each tool call and each decision", () => {
    const agent = testEditor();
    const app = testEditor();
    const texts = (editor: typeof agent, list: string[]) =>
      applyStep(editor, operationsForTexts(editor, list));
    const proposal: Proposal = {
      origin: testEditor().document,
      entries: [
        entry("call-1", texts(agent, ["A", "First paragraph.", "C"])),
        // The user rejects the change of the title, then accepts the other
        // change.
        {
          type: "reject",
          operations: texts(agent, ["Title", "First paragraph.", "C"]),
        },
        {
          type: "accept",
          operations: texts(app, ["Title", "First paragraph.", "C"]),
        },
      ],
    };

    expect(momentsOf(proposal)).toEqual([
      [
        "tool-call",
        "Title | First paragraph. | Second paragraph.",
        "A | First paragraph. | C",
      ],
      [
        "reject",
        "Title | First paragraph. | Second paragraph.",
        "Title | First paragraph. | C",
      ],
      [
        "accept",
        "Title | First paragraph. | C",
        "Title | First paragraph. | C",
      ],
    ]);
  });

  it("starts at the open review", () => {
    const agent = testEditor();
    const app = testEditor();
    const texts = (editor: typeof agent, list: string[]) =>
      applyStep(editor, operationsForTexts(editor, list));
    const title = ["A", "First paragraph.", "Second paragraph."];
    const edit = ["A", "B", "Second paragraph."];
    const proposal: Proposal = {
      origin: testEditor().document,
      entries: [
        // The first review, and a change of the user after it.
        entry("call-1", texts(agent, title)),
        { type: "accept", operations: texts(app, title) },
        { type: "review-end" },
        { type: "outside-change", operations: texts(agent, edit) },
        // The open review.
        entry("call-2", texts(agent, ["A", "B", "C"])),
      ],
    };

    expect(momentsOf(proposal)).toEqual([
      ["tool-call", "A | B | Second paragraph.", "A | B | C"],
    ]);
  });

  it("gives no item for a proposal with no open review", () => {
    expect(momentsOf(createProposal(testEditor().document))).toEqual([]);
  });
});

describe("applyStep: the operations of an entry are JSON", () => {
  it("keeps a prop that an update removes: a replay after JSON gives the same document", () => {
    const editor = BlockNoteEditor.create({
      initialContent: [
        {
          id: "n",
          type: "numberedListItem",
          props: { start: 5 },
          content: "First step",
        },
      ],
      trailingBlock: false,
    });
    const before = editor.document;
    // The list starts at 1 again: the prop `start` has no value.
    const props: Record<string, unknown> = { ...before[0].props };
    delete props.start;
    const operations = valid(
      computeOperations(editor, { document: [{ ...before[0], props }] }),
    ).operations;

    const kept = applyStep(editor, operations);

    expect(editor.document[0].props).not.toHaveProperty("start");
    expect(JSON.parse(JSON.stringify(kept))).toEqual(kept);
    const proposal = withEntry(createProposal(before), entry("call-1", kept));
    const fromJson: Proposal = JSON.parse(JSON.stringify(proposal));
    expect(createProposalEditor(editor.schema, fromJson).document).toEqual(
      editor.document,
    );
  });
});

describe("applyToolCall", () => {
  /** The operations that give the second block of the test document this type and content. */
  function secondBlockAs(
    editor: BlockNoteEditor<any, any, any>,
    block: PartialBlock<any, any, any>,
  ) {
    const [title, first, second] = editor.document;
    return valid(
      computeOperations(editor, {
        document: [title, { ...block, id: first.id }, second],
      }),
    ).operations;
  }

  it("gives a block whose content changes its kind a new ID: the entry removes the block and inserts a new one", () => {
    const editor = testEditor();
    const before = editor.document;
    const table: PartialBlock<any, any, any> = {
      type: "table",
      content: { type: "tableContent", rows: [{ cells: ["One", "Two"] }] },
    };

    const kept = applyToolCall(editor, secondBlockAs(editor, table));

    const [, changed] = editor.document;
    expect(changed.type).toBe("table");
    expect(changed.id).not.toBe(before[1].id);
    expect(kept).toHaveLength(2);
    expect(kept).toContainEqual({ type: "delete", id: before[1].id });
    expect(kept).toContainEqual(
      expect.objectContaining({ type: "insert", block: changed }),
    );
    // A replay of the entry gives the same document, with the new ID.
    const proposal = withEntry(createProposal(before), entry("call-1", kept));
    expect(createProposalEditor(editor.schema, proposal).document).toEqual(
      editor.document,
    );
  });

  it("keeps the ID of a block whose type changes with the same kind of content", () => {
    const editor = testEditor();
    const before = editor.document;
    const operations = secondBlockAs(editor, {
      type: "heading",
      content: "First paragraph.",
    });

    const kept = applyToolCall(editor, operations);

    expect(editor.document[1].type).toBe("heading");
    expect(editor.document[1].id).toBe(before[1].id);
    expect(kept).toEqual(operations);
  });
});

describe("applyStep", () => {
  it("applies the operations, and gives them as they are if each new block comes from an insert", () => {
    const editor = testEditor();
    const operations = operationsForTexts(editor, ["A", "B", "C"]);

    expect(applyStep(editor, operations)).toEqual(operations);
    expect(textsOf(editor.document)).toEqual(["A", "B", "C"]);
  });

  it("gives operations with the block that the editor added by itself, so that a replay has the same ID", () => {
    // The experimental part of the step (`experimental_entryOperations`).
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
    const proposal = withEntry(createProposal(before), entry("call-1", kept));
    expect(createProposalEditor(editor.schema, proposal).document).toEqual(
      after,
    );
    // With the operations as they are, a replay gives the paragraph a
    // different ID.
    const raw = withEntry(createProposal(before), entry("call-1", operations));
    expect(createProposalEditor(editor.schema, raw).document).not.toEqual(
      after,
    );
  });
});
