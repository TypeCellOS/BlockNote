import type { BlockNoteEditor } from "@blocknote/core";
import { SuggestionsExtension } from "@blocknote/core/y";
import type { Mark, Node } from "prosemirror-model";
import { EditorState, type Transaction } from "prosemirror-state";

import type { AreaChange, ChangeOfNode } from "../areaText.js";

// The suggestions of core in the editor of a review: the commands, the
// areas that the editor shows, and the document that the agent reads.

/** The names of the suggestion marks of core. */
const suggestionMarks = new Set([
  "y-attributed-insert",
  "y-attributed-delete",
  "y-attributed-format",
]);

/**
 * The suggestion commands of core in the editor.
 *
 * @internal
 */
export function suggestionsOf(editor: BlockNoteEditor<any, any, any>) {
  const extension = editor.getExtension(SuggestionsExtension);
  if (extension === undefined) {
    throw new Error(
      "The editor has no suggestions extension: give it a collaboration with a suggestion document",
    );
  }
  return extension;
}

/**
 * The ranges of the areas of a document that the editor shows: text with a
 * suggestion mark, with no unchanged text between, in the sequence of the
 * document.
 *
 * @internal
 */
export function areasOf(doc: Node): { from: number; to: number }[] {
  const areas: { from: number; to: number }[] = [];
  doc.descendants((node, pos) => {
    if (!isSuggestionText(node)) {
      return;
    }
    const last = areas.at(-1);
    if (last !== undefined && last.to === pos) {
      last.to = pos + node.nodeSize;
    } else {
      areas.push({ from: pos, to: pos + node.nodeSize });
    }
  });
  return areas;
}

/**
 * The change of each node of a document that the editor shows (see
 * `ChangeOfNode`): a text with a suggestion mark is a change of its area.
 *
 * @internal
 */
export function changesOfDocument(doc: Node): ChangeOfNode {
  const areas = areasOf(doc);
  return (node, pos) => {
    if (!isSuggestionText(node)) {
      return undefined;
    }
    const index = areas.findIndex(({ from, to }) => from <= pos && pos < to);
    if (index === -1) {
      throw new Error("A suggestion of the editor is in no area");
    }
    return { area: index + 1, kind: kindOf(node.marks) };
  };
}

/**
 * The change from a document that the editor shows to the document that
 * the agent reads (the suggestion document): the content with a delete
 * mark goes.
 *
 * @internal
 */
export function withoutDeletedContent(doc: Node): Transaction {
  const tr = EditorState.create({ doc }).tr;
  const deleted: { from: number; to: number }[] = [];
  doc.descendants((node, pos) => {
    if (node.marks.some((mark) => mark.type.name === "y-attributed-delete")) {
      deleted.push({ from: pos, to: pos + node.nodeSize });
      return false;
    }
    return true;
  });
  // From the end: a deletion does not move the positions before it.
  for (const { from, to } of deleted.reverse()) {
    tr.delete(from, to);
  }
  return tr;
}

/** True for a text with a suggestion mark. */
function isSuggestionText(node: Node): boolean {
  return (
    node.isText &&
    node.marks.some((mark) => suggestionMarks.has(mark.type.name))
  );
}

/** The kind of the change of a text with these marks: a change of a format has none. */
function kindOf(marks: readonly Mark[]): AreaChange["kind"] {
  if (marks.some((mark) => mark.type.name === "y-attributed-insert")) {
    return "inserted";
  }
  if (marks.some((mark) => mark.type.name === "y-attributed-delete")) {
    return "removed";
  }
  return undefined;
}
