import type { BlockNoteEditor, PartialBlock } from "@blocknote/core";
import {
  type BlockOperation,
  computeOperations,
} from "@blocknote/xl-ai/text-lens";
import type { Node } from "prosemirror-model";

import {
  applyStep,
  createProposal,
  type Proposal,
  proposalDocument,
  withBatch,
} from "./proposal/index.js";

/**
 * The small document of the tests: a heading and two paragraphs, with fixed
 * IDs. A test makes its editor with the fixture `setupEditor`.
 */
export const testDocument: PartialBlock[] = [
  { id: "title", type: "heading", content: "Title" },
  { id: "p1", type: "paragraph", content: "First paragraph." },
  { id: "p2", type: "paragraph", content: "Second paragraph." },
];

/** Fails the test if the result is an error, and narrows it to the success case. */
export function valid<T extends object>(
  result: T,
): Exclude<T, { error: string }> {
  if ("error" in result && result.error !== undefined) {
    throw new Error(`Unexpected error: ${JSON.stringify(result.error)}`);
  }
  return result as Exclude<T, { error: string }>;
}

/**
 * The operations that give the blocks of the document of the editor these
 * texts, block by block. Nothing changes.
 */
export function operationsForTexts(
  editor: BlockNoteEditor<any, any, any>,
  texts: string[],
): BlockOperation[] {
  const document = editor.document.map((block, index) => ({
    ...block,
    content: texts[index],
  }));
  return valid(computeOperations(editor, { document })).operations;
}

/**
 * The suggestion marks of a document: the mark, the ID and the text of each
 * node with a suggestion mark. A mark on a block (not on its text) has
 * "block" before it.
 */
export function suggestionsOf(doc: Node): string[] {
  const found: string[] = [];
  doc.descendants((node) => {
    for (const mark of node.marks) {
      if (["insertion", "deletion", "modification"].includes(mark.type.name)) {
        const on = node.isText ? "" : "block ";
        found.push(
          `${on}${mark.type.name} ${mark.attrs.id}: ${node.textContent}`,
        );
      }
    }
    return true;
  });
  return found;
}

/** The plain text of each top-level block of a document. */
export function textsOf(blocks: readonly { content?: unknown }[]): string[] {
  return blocks.map(({ content }) =>
    Array.isArray(content)
      ? content.map((item: { text?: string }) => item.text ?? "").join("")
      : "",
  );
}

/**
 * A proposal for the document of the editor, with one batch of a tool call:
 * the operations that `change` gives for the proposal document.
 */
export function proposalWithBatch(
  editor: BlockNoteEditor<any, any, any>,
  change: (proposalEditor: BlockNoteEditor<any, any, any>) => BlockOperation[],
): Proposal {
  const proposal = createProposal(editor.document);
  const proposalEditor = proposalDocument(editor.schema, proposal);
  const operations = applyStep(proposalEditor, change(proposalEditor));
  return withBatch(proposal, {
    source: { type: "tool-call", toolCallId: "call-1", reason: "A reason." },
    operations,
  });
}
