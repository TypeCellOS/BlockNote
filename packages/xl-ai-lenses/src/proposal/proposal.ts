import {
  BlockNoteEditor,
  type PartialBlock,
  UnreachableCaseError,
} from "@blocknote/core";
import { UniqueID } from "@blocknote/core/extensions";
import {
  applyOperations,
  type BlockOperation,
  computeOperations,
  type LensBlock,
} from "@blocknote/xl-ai/text-lens";

import { openEntries } from "./log.js";
import type { Entry, Proposal } from "./types.js";

/** The schema of the document of a proposal: the schema of the editor of the app. */
export type ProposalSchema = BlockNoteEditor<any, any, any>["schema"];

/** A new proposal for a document. It has no changes. */
export function createProposal(origin: readonly LensBlock[]): Proposal {
  return { origin: [...origin], entries: [] };
}

/** The proposal with one more entry. */
export function withEntry(proposal: Proposal, entry: Entry): Proposal {
  return { origin: proposal.origin, entries: [...proposal.entries, entry] };
}

/**
 * Makes an editor with the proposal document: the document as the agent
 * wants it. It is a new headless editor with the origin, each tool call,
 * each reject, and each change of the document between two reviews. Each
 * call gives the same document, with the same block IDs, in each process.
 *
 * For the document as it was after an earlier entry, give a proposal with
 * only the entries up to that one.
 */
export function createProposalEditor(
  schema: ProposalSchema,
  proposal: Proposal,
): BlockNoteEditor<any, any, any> {
  return replay(schema, proposal, "proposal document");
}

/**
 * The fork point of a proposal: the document that the changes of the
 * proposal are relative to. It is the origin with each accept, and each
 * change of the document between two reviews. An editor can show the open
 * changes of the proposal only on this document.
 */
export function forkPoint(
  schema: ProposalSchema,
  proposal: Proposal,
): LensBlock[] {
  return replay(schema, proposal, "fork point").document;
}

/**
 * Applies the operations of one step to a document: a tool call or a
 * reject to a proposal document, an accept to the document of the app.
 * Returns the operations to keep in the entry of the step: a replay of
 * them gives the same document, with the same block IDs (see
 * `createProposalEditor`).
 */
export function applyStep(
  editor: BlockNoteEditor<any, any, any>,
  operations: BlockOperation[],
): BlockOperation[] {
  const before = editor.document;
  applyToDocument(editor, operations);
  return entryOperations(editor, before, operations);
}

/**
 * The operations of an entry in the form of the lens: a prop that an update
 * removes has the value `undefined` (see `asKept`).
 */
export function lensOperations(operations: BlockOperation[]): BlockOperation[] {
  return operations.map(fromKept);
}

/**
 * An entry that changes one of the two documents of a proposal during a
 * review: a tool call or a decision.
 */
export type ChangeEntry = Extract<
  Entry,
  { type: "tool-call" | "reject" | "accept" }
>;

/** True if the entry is a tool call or a decision (see `ChangeEntry`). */
export function isChangeEntry(entry: Entry): entry is ChangeEntry {
  return (
    entry.type === "tool-call" ||
    entry.type === "reject" ||
    entry.type === "accept"
  );
}

/**
 * The two documents of a proposal during its open review: after each tool
 * call and each decision of the review, in sequence. Each item has the same
 * two editors, thus read them before the next item.
 */
export function* documentsOfOpenReview(
  schema: ProposalSchema,
  proposal: Proposal,
): Generator<{
  entry: ChangeEntry;
  forkPoint: BlockNoteEditor<any, any, any>;
  proposalDocument: BlockNoteEditor<any, any, any>;
}> {
  const open = openEntries(proposal);
  // The proposal at the start of the open review. No change is open there:
  // its two documents are the same.
  const start = {
    origin: proposal.origin,
    entries: proposal.entries.slice(0, proposal.entries.length - open.length),
  };
  const forkPoint = replay(schema, start, "fork point");
  const proposalDocument = replay(schema, start, "proposal document");
  for (const entry of open) {
    applyEntry(forkPoint, entry, "fork point");
    applyEntry(proposalDocument, entry, "proposal document");
    if (isChangeEntry(entry)) {
      yield { entry, forkPoint, proposalDocument };
    }
  }
}

/**
 * Applies operations to the document of an editor, as one transaction: a
 * proposal document, or the document of the app for an accept.
 *
 * @internal
 */
export function applyToDocument(
  editor: BlockNoteEditor<any, any, any>,
  operations: BlockOperation[],
): void {
  editor.transact((tr) => {
    // The operations are not typed text: the autolink plugin of the editor
    // must not change a URL of the text into a link.
    tr.setMeta("preventAutolink", true);
    applyOperations(tr, lensOperations(operations));
  });
}

/**
 * Applies the operations of a tool call to a proposal document, and returns
 * the operations to keep in its entry (see `applyStep`).
 *
 * A block whose content changes its kind (text, a table, or no content) is
 * a new block in the proposal document: it gets a new ID. For example, the
 * agent writes a table in the place of a paragraph. The proposal then has a
 * removed paragraph and a new table.
 *
 * @internal
 */
export function applyToolCall(
  editor: BlockNoteEditor<any, any, any>,
  operations: BlockOperation[],
): BlockOperation[] {
  // REVIEW: a decision to check. Without the new ID, the display must show
  // the two forms of one block. The display library cannot do that in one
  // block: it put the new content into a block with a random ID, an accept
  // of the area did not end the review, and a reload showed different IDs.
  // The cost: such a block does not keep its ID through the change of the
  // agent. The other option: the display shows the change as a removed
  // block and a new block with the same ID, as the two places of a moved
  // block.
  const before = editor.document;
  applyToDocument(editor, operations);
  renewChangedKinds(editor, before);
  return entryOperations(editor, before, operations);
}

/**
 * One of the two documents of a proposal: a headless editor with the
 * origin, and the operations of each entry for that document.
 *
 * @internal
 */
export function replay(
  schema: ProposalSchema,
  proposal: Proposal,
  document: "proposal document" | "fork point",
): BlockNoteEditor<any, any, any> {
  const editor = headlessEditor(schema, proposal.origin);
  for (const entry of proposal.entries) {
    applyEntry(editor, entry, document);
  }
  return editor;
}

/**
 * The IDs of the blocks, with the blocks in them.
 *
 * @internal
 */
export function blockIds(blocks: readonly LensBlock[]): string[] {
  return blocks.flatMap((block) => [block.id, ...blockIds(block.children)]);
}

// REVIEW: a decision to check. An entry is JSON (an app keeps the proposal
// as JSON), and JSON has no `undefined`. But an update of the lens removes
// a prop with the value `undefined` (for example the start number of a
// numbered list that starts at 1 again): after JSON, that update changed
// nothing, and the change of the agent was gone after a reload. Thus an
// entry has `null` for a removed prop. The other option is a change in the
// lens: operations that JSON keeps.

/** An operation in the form of an entry: a prop that an update removes has the value `null`. */
function asKept(operation: BlockOperation): BlockOperation {
  return withProps(operation, (value) => (value === undefined ? null : value));
}

/** An operation of an entry in the form of the lens: a prop that an update removes has the value `undefined`. */
function fromKept(operation: BlockOperation): BlockOperation {
  return withProps(operation, (value) => (value === null ? undefined : value));
}

/** An update with a new value for each of its props. Each other operation as it is. */
function withProps(
  operation: BlockOperation,
  change: (value: unknown) => unknown,
): BlockOperation {
  if (operation.type !== "update" || operation.update.props === undefined) {
    return operation;
  }
  const props = Object.fromEntries(
    Object.entries(operation.update.props).map(([name, value]) => [
      name,
      change(value),
    ]),
  );
  return { ...operation, update: { ...operation.update, props } };
}

/** The operations to keep in the entry of a step that changed `before` into the document of the editor. */
function entryOperations(
  editor: BlockNoteEditor<any, any, any>,
  before: readonly LensBlock[],
  operations: BlockOperation[],
): BlockOperation[] {
  return experimental_entryOperations(
    editor.schema,
    before,
    editor.document,
    operations,
  ).map(asKept);
}

/** Gives a new ID to each block of the editor whose content has a different kind than in `before`. */
function renewChangedKinds(
  editor: BlockNoteEditor<any, any, any>,
  before: readonly LensBlock[],
) {
  const kinds = new Map<string, string>();
  for (const block of flat(before)) {
    kinds.set(block.id, contentKind(editor, block));
  }
  const changed = new Set(
    flat(editor.document)
      .filter((block) => {
        const kind = kinds.get(block.id);
        return kind !== undefined && kind !== contentKind(editor, block);
      })
      .map((block) => block.id),
  );
  if (changed.size === 0) {
    return;
  }
  editor.transact((tr) => {
    // A new attribute does not move a position.
    tr.doc.descendants((node, pos) => {
      if (changed.has(node.attrs.id)) {
        tr.setNodeAttribute(pos, "id", UniqueID.options.generateID());
      }
      return true;
    });
  });
}

/** The kind of the content of a block: `inline`, `table` or `none` (see `BlockConfig.content`). */
function contentKind(
  editor: BlockNoteEditor<any, any, any>,
  block: LensBlock,
): string {
  return editor.schema.blockSchema[block.type].content;
}

/** The blocks, with the blocks in them. */
function flat(blocks: readonly LensBlock[]): LensBlock[] {
  return blocks.flatMap((block) => [block, ...flat(block.children)]);
}

/** Applies an entry to one of the two documents of a proposal. */
function applyEntry(
  editor: BlockNoteEditor<any, any, any>,
  entry: Entry,
  document: "proposal document" | "fork point",
) {
  const operations = operationsFor(entry, document);
  if (operations.length > 0) {
    applyToDocument(editor, operations);
  }
}

/** The operations of an entry for one of the two documents of a proposal. */
function operationsFor(
  entry: Entry,
  document: "proposal document" | "fork point",
): BlockOperation[] {
  switch (entry.type) {
    case "tool-call":
    case "reject":
      return document === "proposal document" ? entry.operations : [];
    case "accept":
      return document === "fork point" ? entry.operations : [];
    case "outside-change":
      return entry.operations;
    case "review-end":
      return [];
    default:
      throw new UnreachableCaseError(entry);
  }
}

/**
 * EXPERIMENTAL: a repair after the fact. Remove it when the operations of a
 * tool call contain each block of their result (a change in the lens).
 *
 * Gives the operations to keep in an entry: operations that change `before`
 * into `after`, with the same block IDs in each replay of the proposal.
 *
 * Why it is necessary: later entries and the decisions of a user name
 * blocks by their IDs. But if a list that must have blocks has none (a
 * document, a column, or a tab that the lens keeps for the minimum of its
 * tab set), the editor adds an empty paragraph with a random ID. No
 * operation inserts it, thus each replay gives it a different ID.
 *
 * What it does: if `after` has such a block, it gives the operations of a
 * JSON write of `after`, which insert each new block with its ID. Else it
 * gives the operations as they are.
 */
function experimental_entryOperations(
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
