import { BlockNoteEditor, type PartialBlock } from "@blocknote/core";
import {
  type BlockOperation,
  computeOperations,
} from "@blocknote/xl-ai/text-lens";

import { applyStep } from "./proposal/index.js";
import type { Copies, Entry } from "./proposal/index.js";
import { testDocument, valid } from "./testUtil.js";

// Helpers for the tests of the log of a proposal, without an agent. A test
// makes the operations of each entry with two headless editors: `agent` has
// the proposal document, and `app` has the document of the app.

/** The blocks of a document of a test. */
export type Blocks = PartialBlock<any, any, any>[];

/** The two documents of a new proposal, with its origin. */
export function documentsOf(content: Blocks = testDocument) {
  const agent = editorWith(content);
  const app = editorWith(content);
  return { agent, app, schema: agent.schema, origin: app.document };
}

/** Gives the document of the editor these blocks, and returns the operations for an entry. */
export function write(
  editor: BlockNoteEditor<any, any, any>,
  document: Blocks,
): BlockOperation[] {
  const operations = valid(computeOperations(editor, { document })).operations;
  return applyStep(editor, operations);
}

/** The document of the editor, with a new text for the blocks with these IDs. */
export function withTexts(
  editor: BlockNoteEditor<any, any, any>,
  texts: Record<string, string>,
): Blocks {
  return editor.document.map((block) =>
    block.id in texts ? { ...block, content: texts[block.id] } : block,
  );
}

/** An entry of a tool call with no reason. */
export function toolCall(
  operations: BlockOperation[],
  toolCallId = "call",
): Entry {
  return { type: "tool-call", toolCallId, reason: "", operations };
}

/** An entry of an accept. It has copies if the test gives them. */
export function acceptEntry(
  operations: BlockOperation[],
  options: DecisionOptions = {},
): Extract<Entry, { type: "accept" }> {
  return { type: "accept", operations, ...decisionFields(options) };
}

/** An entry of a reject: as `acceptEntry`. */
export function rejectEntry(
  operations: BlockOperation[],
  options: DecisionOptions = {},
): Extract<Entry, { type: "reject" }> {
  return { type: "reject", operations, ...decisionFields(options) };
}

/** What a test can say of a decision: its copies. */
type DecisionOptions = { copies?: Copies };

function decisionFields({ copies }: DecisionOptions) {
  if (copies === undefined) {
    return {};
  }
  return { copies };
}

function editorWith(content: Blocks) {
  return BlockNoteEditor.create({
    initialContent: content,
    trailingBlock: false,
  });
}
