import {
  type Block,
  type BlockInfo,
  type BlockNoteEditor,
  getBlockInfoFromNode,
  getBlockInfoNearPos,
  nodeToBlock,
} from "@blocknote/core";
import type { LensBlock } from "@blocknote/xl-ai/text-lens";
import type { DataUIPart, ToolSet } from "ai";
import type { Node } from "prosemirror-model";
import type { Transaction } from "prosemirror-state";

import type { DocumentAgentDataTypes } from "../definitions/index.js";
import type { ToolkitImplementation } from "../tools/index.js";

// The selection of the user, for the agent. The agent reads the document
// without the selection. Thus a request that is about the selection tells
// the agent the selected text and the blocks around it (see `send` of the
// document agent extension, option `useSelection`). A branch gives the
// selection as data (`AgentSelection`). This file gives it as a data part
// of the message of the user, with its blocks in the format of the toolkit.

/**
 * The selection of the user, in the document that the agent reads. Each
 * block is without its child blocks.
 *
 * - `text`: the selected text, with the blocks that it is in.
 * - `cursor`: no text is selected. The block of the cursor, and its text
 *   before the cursor.
 * - `emptyBlock`: no text is selected, and the cursor is in an empty block:
 *   a block whose inline content is empty, for example an empty paragraph.
 *   A text format does not show such a block. Thus the place is the blocks
 *   around it: the nearest block before it and the nearest block after it,
 *   in the order of the document, that have content and are not such an
 *   empty block. `undefined` for a side without such a block: the start or
 *   the end of the document.
 *
 * @internal
 */
export type AgentSelection =
  | { type: "text"; text: string; blocks: LensBlock[] }
  | { type: "cursor"; block: LensBlock; textBefore: string }
  | {
      type: "emptyBlock";
      before: LensBlock | undefined;
      after: LensBlock | undefined;
    };

/**
 * The selection of the user as a data part of the message of the user (see
 * `DocumentAgentDataTypes`), with its blocks in the format of the toolkit.
 * The chat route makes the text for the model from it (`convertDataPart`
 * of the definition of the toolkit), and a chat window can show it.
 *
 * `editor` has the schema of the blocks of the selection.
 *
 * @internal
 */
export function selectionPart(
  toolkit: ToolkitImplementation<ToolSet>,
  editor: BlockNoteEditor<any, any, any>,
  selection: AgentSelection,
): DataUIPart<Pick<DocumentAgentDataTypes, "selection">> {
  function sourceOf(block: LensBlock | undefined): string | undefined {
    return block === undefined ? undefined : toolkit.source(editor, [block]);
  }

  switch (selection.type) {
    case "text":
      return {
        type: "data-selection",
        data: {
          type: "text",
          text: selection.text,
          source: toolkit.source(editor, selection.blocks),
        },
      };
    case "cursor":
      return {
        type: "data-selection",
        data: {
          type: "cursor",
          source: toolkit.source(editor, [selection.block]),
          textBefore: selection.textBefore,
        },
      };
    case "emptyBlock":
      return {
        type: "data-selection",
        data: {
          type: "emptyBlock",
          before: sourceOf(selection.before),
          after: sourceOf(selection.after),
        },
      };
  }
}

/**
 * The selection of the user in the document that the agent reads. `toRead`
 * is the change from the document that the editor shows to that document,
 * for example the change that applies each suggestion: the selection goes
 * through it. A selected text that `toRead` removes is not in the
 * selection.
 *
 * @internal
 */
export function selectionAfterChange(
  editor: BlockNoteEditor<any, any, any>,
  toRead: Transaction,
): AgentSelection {
  const { doc } = toRead;
  const { from, to, empty } = editor.prosemirrorState.selection.map(
    doc,
    toRead.mapping,
  );
  if (empty) {
    const info = getBlockInfoNearPos(toRead, from);
    if (isEmptyBlock(info)) {
      return { type: "emptyBlock", ...blocksAround(doc, info.block.beforePos) };
    }
    const $cursor = doc.resolve(from);
    const textBefore = $cursor.parent.textBetween(0, $cursor.parentOffset);
    return {
      type: "cursor",
      block: withoutChildBlocks(info.block.node, doc),
      textBefore,
    };
  }
  // The blocks with selected content of their own. Not a block that only
  // has a child block in the selection, and not a block next to the
  // selection of which no character is selected.
  const blocks: Block<any, any, any>[] = [];
  doc.nodesBetween(from, to, (node, pos) => {
    if (node.type.isInGroup("bnBlock")) {
      const info = getBlockInfoFromNode(node, pos);
      if (info.hasContent && info.contentStart < to && info.contentEnd > from) {
        blocks.push(withoutChildBlocks(node, doc));
      }
    }
    return true;
  });
  return { type: "text", text: doc.textBetween(from, to, "\n"), blocks };
}

/** The block of a node, without its child blocks. */
function withoutChildBlocks(node: Node, doc: Node): Block<any, any, any> {
  return { ...nodeToBlock(node, doc), children: [] };
}

/**
 * True for a block whose inline content is empty: for example an empty
 * paragraph, heading or list item. Not for a code block (plain content), a
 * table or an image.
 */
function isEmptyBlock(info: BlockInfo): boolean {
  return (
    info.hasContent && info.contentKind === "inline" && info.isContentEmpty
  );
}

/**
 * The blocks around the block at `pos`: the nearest block before it and the
 * nearest block after it, in the order of the document (a block before its
 * child blocks), that have content and are not empty. `undefined` for a
 * side without such a block. A block that only has child blocks (a column)
 * has no content.
 */
function blocksAround(
  doc: Node,
  pos: number,
): { before: LensBlock | undefined; after: LensBlock | undefined } {
  let before: Node | undefined;
  let after: Node | undefined;
  doc.descendants((node, nodePos) => {
    // The content of a block has no blocks in it.
    if (after !== undefined || node.type.isInGroup("blockContent")) {
      return false;
    }
    if (!node.type.isInGroup("bnBlock") || nodePos === pos) {
      return true;
    }
    const info = getBlockInfoFromNode(node, nodePos);
    // A limit: a block with content can have no text in a format, for
    // example an image without a URL in markdown. The request then has an
    // empty text for that side, not the next block that the format shows.
    if (info.hasContent && !isEmptyBlock(info)) {
      if (nodePos < pos) {
        before = node;
      } else {
        after = node;
      }
    }
    return true;
  });
  return {
    before: before === undefined ? undefined : withoutChildBlocks(before, doc),
    after: after === undefined ? undefined : withoutChildBlocks(after, doc),
  };
}
