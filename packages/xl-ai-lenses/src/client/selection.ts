import {
  type Block,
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
 * The selection of the user, in the document that the agent reads: the
 * selected text with the blocks that it is in, or, if no text is selected,
 * the block of the cursor and its text before the cursor. Each block is
 * without its child blocks.
 *
 * @internal
 */
export type AgentSelection =
  | { type: "text"; text: string; blocks: LensBlock[] }
  | { type: "cursor"; block: LensBlock; textBefore: string };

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
  if (selection.type === "text") {
    return {
      type: "data-selection",
      data: {
        type: "text",
        text: selection.text,
        source: toolkit.source(editor, selection.blocks),
      },
    };
  }
  return {
    type: "data-selection",
    data: {
      type: "cursor",
      source: toolkit.source(editor, [selection.block]),
      textBefore: selection.textBefore,
    },
  };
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
    const $cursor = doc.resolve(from);
    const { block } = getBlockInfoNearPos(toRead, from);
    const textBefore = $cursor.parent.textBetween(0, $cursor.parentOffset);
    return {
      type: "cursor",
      block: withoutChildBlocks(block.node, doc),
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
