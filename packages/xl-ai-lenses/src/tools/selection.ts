import type { BlockNoteEditor } from "@blocknote/core";
import { type LensBlock, markdownFormat } from "@blocknote/xl-ai/text-lens";
import type { DataUIPart } from "ai";

import type { DocumentAgentDataTypes } from "../definitions/index.js";

// YED: todo: should drop hardcoded dependency on markdown, or move it to markdown tools

// The selection of the user, for the agent of the markdown tools. The agent
// reads the document as markdown, without the selection. Thus a request
// that is about the selection tells the agent the selected text and the
// blocks around it (see `send` of the document agent extension, option
// `useSelection`). A branch gives the selection as data (`AgentSelection`).
// This file gives it as a data part of the message of the user, with the
// markdown of its blocks, the format of the tools.

/**
 * The selection of the user, in the document that the agent reads: the
 * selected text with the blocks that it is in, or, if no text is selected,
 * the block of the cursor and its text before the cursor. Each block is
 * without its child blocks.
 */
export type AgentSelection =
  | { type: "text"; text: string; blocks: LensBlock[] }
  | { type: "cursor"; block: LensBlock; textBefore: string };

/**
 * The selection of the user as a data part of the message of the user (see
 * `DocumentAgentDataTypes`): the markdown of its blocks, the format of the
 * tools of the agent. The chat route makes the text for the model from it
 * (see `convertDocumentAgentDataPart`), and a chat window can show it.
 *
 * `editor` has the schema of the blocks of the selection.
 */
export function selectionPart(
  editor: BlockNoteEditor<any, any, any>,
  selection: AgentSelection,
): DataUIPart<Pick<DocumentAgentDataTypes, "selection">> {
  if (selection.type === "text") {
    return {
      type: "data-selection",
      data: {
        type: "text",
        text: selection.text,
        markdown: markdownOf(editor, selection.blocks),
      },
    };
  }
  return {
    type: "data-selection",
    data: {
      type: "cursor",
      markdown: markdownOf(editor, [selection.block]),
      textBefore: selection.textBefore,
    },
  };
}

// The same function is in `decisions.ts`. The two become one when the
// markdown of blocks gets its own file.
function markdownOf(
  editor: BlockNoteEditor<any, any, any>,
  blocks: readonly LensBlock[],
): string {
  return markdownFormat.serialize(editor, blocks).trim();
}
