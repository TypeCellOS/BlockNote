import { BlockNoteEditor, type PartialBlock } from "@blocknote/core";
import {
  applyOperations,
  type BlockOperation,
  computeOperations,
  type LensBlock,
} from "@blocknote/xl-ai/text-lens";

import type { Batch, Proposal } from "./types.js";

/** The schema of the document of a proposal: the schema of the editor of the app. */
export type ProposalSchema = BlockNoteEditor<any, any, any>["schema"];

/** A new proposal for a document. It has no changes. */
export function createProposal(origin: readonly LensBlock[]): Proposal {
  return { origin: [...origin], batches: [] };
}

/** The proposal with one more batch. */
export function withBatch(proposal: Proposal, batch: Batch): Proposal {
  return { origin: proposal.origin, batches: [...proposal.batches, batch] };
}

/**
 * Makes the proposal document: a new headless editor with the origin, and
 * the operations of each batch applied. Each call gives the same document,
 * with the same block IDs, in each process.
 *
 * For the document as it was after an earlier batch, give a proposal with
 * only the batches up to that one.
 */
export function proposalDocument(
  schema: ProposalSchema,
  proposal: Proposal,
): BlockNoteEditor<any, any, any> {
  const editor = headlessEditor(schema, proposal.origin);
  for (const batch of proposal.batches) {
    applyToDocument(editor, batch.operations);
  }
  return editor;
}

/**
 * Applies the operations of one step to a proposal document. Returns the
 * operations to keep in the batch of the step: a replay of them gives the
 * same document, with the same block IDs (see `proposalDocument`).
 */
export function applyStep(
  editor: BlockNoteEditor<any, any, any>,
  operations: BlockOperation[],
): BlockOperation[] {
  const before = editor.document;
  applyToDocument(editor, operations);
  return experimental_batchOperations(
    editor.schema,
    before,
    editor.document,
    operations,
  );
}

/**
 * Applies operations to the document of an editor, as one transaction: a
 * proposal document, or the document of the app for an accept.
 */
export function applyToDocument(
  editor: BlockNoteEditor<any, any, any>,
  operations: BlockOperation[],
): void {
  editor.transact((tr) => {
    // The operations are not typed text: the autolink plugin of the editor
    // must not change a URL of the text into a link.
    tr.setMeta("preventAutolink", true);
    applyOperations(tr, operations);
  });
}

/**
 * EXPERIMENTAL: a repair after the fact. Remove it when the operations of a
 * tool call contain each block of their result (a change in the lens).
 *
 * Gives the operations to keep in a batch: operations that change `before`
 * into `after`, with the same block IDs in each replay of the proposal.
 *
 * Why it is necessary: later batches and the decisions of a user name
 * blocks by their IDs. But if a list that must have blocks has none (a
 * document, a column, or a tab that the lens keeps for the minimum of its
 * tab set), the editor adds an empty paragraph with a random ID. No
 * operation inserts it, thus each replay gives it a different ID.
 *
 * What it does: if `after` has such a block, it gives the operations of a
 * JSON write of `after`, which insert each new block with its ID. Else it
 * gives the operations as they are.
 */
function experimental_batchOperations(
  schema: ProposalSchema,
  before: readonly LensBlock[],
  after: readonly LensBlock[],
  operations: BlockOperation[],
): BlockOperation[] {
  const known = new Set(blockIds(before));
  for (const operation of operations) {
    if (operation.type === "insert") {
      for (const id of blockIds([operation.block])) {
        known.add(id);
      }
    }
  }
  if (blockIds(after).every((id) => known.has(id))) {
    return operations;
  }
  const result = computeOperations(headlessEditor(schema, before), {
    document: [...after],
  });
  if (result.error !== undefined) {
    // `after` is the document of an editor: it fits the schema.
    throw new Error(`The document of an editor is not valid: ${result.error}`);
  }
  return result.operations;
}

/**
 * A headless editor with the blocks. It has no trailing block: it must not
 * add a block that the document does not have.
 */
function headlessEditor(
  schema: ProposalSchema,
  blocks: readonly LensBlock[],
): BlockNoteEditor<any, any, any> {
  return BlockNoteEditor.create({
    schema,
    initialContent: blocks as PartialBlock<any, any, any>[],
    trailingBlock: false,
  });
}

/** The IDs of the blocks, with the blocks in them. */
function blockIds(blocks: readonly LensBlock[]): string[] {
  return blocks.flatMap((block) => [block.id, ...blockIds(block.children)]);
}
