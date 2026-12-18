import type { BlockNoteEditor } from "@blocknote/core";
import type { Mark, Node } from "prosemirror-model";

import { areaOf, SUGGESTION_MARKS } from "../areas.js";
import { blockIdsIn, placeMark } from "../display.js";

// The suggestions of the net-difference display as data: what each one
// shows, and where it is. The rule for the tool calls of an area compares
// them in two displays (see `areaToolCalls.ts`).

/**
 * An area of the display, with its suggestions.
 *
 * @internal
 */
export type DisplayArea = {
  /** The number of the area: 1, 2, 3 and so on, in the sequence of the document. */
  id: number;
  /** The suggestions of the area, in the sequence of the document. */
  suggestions: AreaSuggestion[];
};

/**
 * One suggestion of an area: what it shows, and where it is.
 *
 * @internal
 */
export type AreaSuggestion = {
  /**
   * The blocks of the suggestion (their IDs): the block that it is in. For
   * a place, each block at that place.
   */
  blockIds: string[];
  /**
   * True if the suggestion is a place of blocks: an inserted or a removed
   * block, or group of child blocks. A moved block has two places.
   */
  place: boolean;
  /**
   * What the suggestion shows: the kind of its mark with the inserted or
   * the removed content, or with the changed attribute. It has no ID of a
   * block, thus it is the same for a copy of a block.
   */
  content: string;
  /**
   * The range of the suggestion in the document of the app: the document
   * of the display without the inserted content. An inserted content has
   * no size there.
   */
  inDocument: DocumentRange;
  /**
   * The range of the suggestion in the proposal document: the document of
   * the display without the removed content. A removed content has no size
   * there.
   */
  inProposal: DocumentRange;
};

/**
 * A range of positions in a document.
 *
 * @internal
 */
export type DocumentRange = { from: number; to: number };

/**
 * The areas that the display shows, in the sequence of the document. No
 * area if the editor shows no proposal.
 *
 * @internal
 */
export function areasOf(editor: BlockNoteEditor<any, any, any>): DisplayArea[] {
  return areasOfDocument(editor.prosemirrorState.doc);
}

/**
 * The areas of a document with suggestions (see `displayOf`), in the
 * sequence of the document.
 *
 * @internal
 */
export function areasOfDocument(doc: Node): DisplayArea[] {
  const areas = new Map<number, AreaSuggestion[]>();
  // The position of the walk in each of the two documents.
  const position = { inDocument: 0, inProposal: 0 };

  /** `outside`: true for a document that does not have the node, because the node is in inserted or in removed content. */
  function visit(node: Node, blockId: string | undefined, outside: Outside) {
    const marks = node.marks.filter(isSuggestion);
    const names = marks.map(({ type }) => type.name);
    // A block (a block container, a column) has an ID.
    const id: string | undefined =
      typeof node.attrs.id === "string" ? node.attrs.id : blockId;
    const here = {
      inDocument: outside.inDocument || names.includes("insertion"),
      inProposal: outside.inProposal || names.includes("deletion"),
    };
    const from = { ...position };
    const atPlace = placeMark(node) === undefined ? [] : blockIdsIn(node);
    const suggestions: AreaSuggestion[] = [];
    for (const mark of marks) {
      if (id !== undefined) {
        // A node with the mark of a place has no other suggestion mark.
        const place = atPlace.length > 0;
        const suggestion = {
          blockIds: place ? atPlace : [id],
          place,
          content: contentOf(mark, node),
          inDocument: { from: from.inDocument, to: from.inDocument },
          inProposal: { from: from.inProposal, to: from.inProposal },
        };
        suggestions.push(suggestion);
        areas.set(areaOf(mark), [
          ...(areas.get(areaOf(mark)) ?? []),
          suggestion,
        ]);
      }
    }
    if (node.isLeaf) {
      advance(node.nodeSize, here);
    } else {
      // The start of the node, its content and its end.
      advance(1, here);
      node.forEach((child) => visit(child, id, here));
      advance(1, here);
    }
    for (const suggestion of suggestions) {
      suggestion.inDocument.to = position.inDocument;
      suggestion.inProposal.to = position.inProposal;
    }
  }

  function advance(size: number, outside: Outside) {
    if (!outside.inDocument) {
      position.inDocument += size;
    }
    if (!outside.inProposal) {
      position.inProposal += size;
    }
  }

  doc.forEach((child) =>
    visit(child, undefined, { inDocument: false, inProposal: false }),
  );
  return [...areas]
    .map(([id, suggestions]) => ({ id, suggestions }))
    .sort((a, b) => a.id - b.id);
}

/** For each of the two documents: true if the document does not have a node. */
type Outside = { inDocument: boolean; inProposal: boolean };

/** What a suggestion shows (see `AreaSuggestion`). `node` is the node with the mark. */
function contentOf(mark: Mark, node: Node): string {
  if (mark.type.name === "modification") {
    // The changed attribute, with its two values.
    return JSON.stringify({ ...mark.attrs, id: undefined, area: undefined });
  }
  return JSON.stringify([mark.type.name, withoutIds(node)]);
}

/** A node as JSON, without the IDs of its blocks and without its suggestions. */
function withoutIds(node: Node): unknown {
  return {
    type: node.type.name,
    attrs: { ...node.attrs, id: undefined },
    text: node.text,
    marks: node.marks
      .filter((mark) => !isSuggestion(mark))
      .map((mark) => mark.toJSON()),
    content: node.children.map(withoutIds),
  };
}

function isSuggestion(mark: Mark): boolean {
  return SUGGESTION_MARKS.includes(mark.type.name);
}
