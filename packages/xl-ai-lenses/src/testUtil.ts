import type { Block, BlockNoteEditor, PartialBlock } from "@blocknote/core";
import {
  applyOperations,
  type BlockOperation,
  computeOperations,
} from "@blocknote/xl-ai/text-lens";
import type { Node } from "prosemirror-model";
import { TextSelection } from "prosemirror-state";

import {
  applyStep,
  createProposal,
  createProposalEditor,
  type Proposal,
  withEntry,
} from "./proposal/index.js";
import type { ToolTarget } from "./tools/index.js";

/**
 * The small document of the tests: a heading and two paragraphs, with fixed
 * IDs. A test makes its editor with the fixture `setupEditor`.
 */
export const testDocument: PartialBlock[] = [
  { id: "title", type: "heading", content: "Title" },
  { id: "p1", type: "paragraph", content: "First paragraph." },
  { id: "p2", type: "paragraph", content: "Second paragraph." },
];

/** A table with the ID "table", and with these texts in the cells of its rows. */
export function tableOf(rows: string[][]): PartialBlock {
  return {
    id: "table",
    type: "table",
    content: { type: "tableContent", rows: rows.map((cells) => ({ cells })) },
  };
}

/** The texts of the cells of the table of a document, by row. */
export function rowsOf(blocks: readonly Block<any, any, any>[]): string[][] {
  const content = blocks.find(({ type }) => type === "table")?.content;
  if (content === undefined || Array.isArray(content)) {
    throw new Error("The document has no table");
  }
  return content.rows.map((row) =>
    row.cells.map((cell) => {
      // A cell is its inline content, or a cell with its inline content.
      const inline = Array.isArray(cell) ? cell : cell.content;
      return textsOf([{ content: inline }])[0];
    }),
  );
}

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
 * The suggestion marks of a document: the mark, the area and the text of
 * each node with a suggestion mark. A mark on a block (not on its text) has
 * "block" before it.
 */
export function suggestionsOf(doc: Node): string[] {
  const found: string[] = [];
  doc.descendants((node) => {
    for (const mark of node.marks) {
      if (["insertion", "deletion", "modification"].includes(mark.type.name)) {
        const on = node.isText ? "" : "block ";
        found.push(
          `${on}${mark.type.name} ${mark.attrs.area}: ${node.textContent}`,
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
 * A proposal for the document of the editor, with one entry of a tool call:
 * the operations that `change` gives for the proposal document.
 */
export function proposalWithEntry(
  editor: BlockNoteEditor<any, any, any>,
  change: (proposalEditor: BlockNoteEditor<any, any, any>) => BlockOperation[],
): Proposal {
  const proposal = createProposal(editor.document);
  const proposalEditor = createProposalEditor(editor.schema, proposal);
  const operations = applyStep(proposalEditor, change(proposalEditor));
  return withEntry(proposal, {
    type: "tool-call",
    toolCallId: "call-1",
    reason: "A reason.",
    operations,
  });
}

/**
 * Selects the text in the editor, or puts the cursor after it with
 * `cursorAfter`. The text must be in the text of one block of the
 * document, one time.
 */
export function selectText(
  editor: BlockNoteEditor<any, any, any>,
  text: string,
  { cursorAfter = false }: { cursorAfter?: boolean } = {},
): void {
  const found: number[] = [];
  editor.prosemirrorState.doc.descendants((node, pos) => {
    const index = node.isTextblock ? node.textContent.indexOf(text) : -1;
    if (index !== -1) {
      found.push(pos + 1 + index);
    }
    return true;
  });
  if (found.length !== 1) {
    throw new Error(`The text "${text}" is not in the document one time`);
  }
  const from = found[0];
  const to = from + text.length;
  editor.transact((tr) =>
    tr.setSelection(TextSelection.create(tr.doc, cursorAfter ? to : from, to)),
  );
}

/**
 * The base as the target of the tool calls of a run, for the tests of the
 * tools: the change of a tool call goes into the document of the editor at
 * once, without a review, as one transaction.
 */
export function createBaseTarget(
  editor: BlockNoteEditor<any, any, any>,
): ToolTarget {
  return {
    // A step has no pause. Thus, the steps run one at a time.
    async step(run) {
      const result = run(editor);
      if (result.change === undefined) {
        return result.output;
      }
      const { operations } = result.change;
      editor.transact((tr) => {
        // The steps come from operations, not from a user who types: the
        // autolink plugin of the editor must not change a URL of the text
        // into a link.
        tr.setMeta("preventAutolink", true);
        applyOperations(tr, operations);
      });
      return result.output(editor);
    },
  };
}
