import {
  BlockNoteEditor,
  getNodeById,
  type PartialBlock,
} from "@blocknote/core";
import type { Attrs, Node } from "prosemirror-model";
import type { Transaction } from "prosemirror-state";

import { DocumentAgentSuggestionMarks } from "./client/proposal/suggestionMarks.js";
import { testDocument } from "./testUtil.js";

// Documents with suggestion marks for the unit tests of the display, without
// the suggestion transform: a test puts the marks itself. The ID of a mark
// is the number of its area.

/** A transaction on a document with the blocks, in a schema with the suggestion marks. */
export function transactionFor(
  blocks: PartialBlock[] = testDocument,
): Transaction {
  const editor = BlockNoteEditor.create({
    initialContent: blocks,
    trailingBlock: false,
    extensions: [DocumentAgentSuggestionMarks()],
  });
  return editor.prosemirrorState.tr;
}

/** Puts the mark on the text. The text must be in the document one time. */
export function markText(
  tr: Transaction,
  text: string,
  name: SuggestionMark,
  id = 0,
) {
  const found: number[] = [];
  tr.doc.descendants((node, pos) => {
    const index = node.text?.indexOf(text) ?? -1;
    if (index !== -1) {
      found.push(pos + index);
    }
    return true;
  });
  if (found.length !== 1) {
    throw new Error(`The text "${text}" is not in the document one time`);
  }
  const mark = tr.doc.type.schema.marks[name].create({ id });
  tr.addMark(found[0], found[0] + text.length, mark);
}

/** Puts the mark on the block with the ID (its block container). */
export function markBlock(
  tr: Transaction,
  id: string,
  name: SuggestionMark,
  attrs: Attrs = {},
) {
  const mark = tr.doc.type.schema.marks[name].create({ id: 0, ...attrs });
  tr.addNodeMark(blockOf(tr.doc, id).posBeforeNode, mark);
}

/**
 * Puts a "modification" mark on the content node of the block (for example
 * its paragraph), where the display has the changes of a type or of an
 * attribute.
 */
export function markBlockContent(tr: Transaction, id: string, attrs: Attrs) {
  const mark = tr.doc.type.schema.marks.modification.create(attrs);
  tr.addNodeMark(blockOf(tr.doc, id).posBeforeNode + 1, mark);
}

export function blockOf(doc: Node, id: string) {
  const found = getNodeById(id, doc);
  if (found === undefined) {
    throw new Error(`Block ${id} is not in the document`);
  }
  return found;
}

type SuggestionMark = "insertion" | "deletion" | "modification";
