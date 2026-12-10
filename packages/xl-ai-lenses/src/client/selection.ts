import type { BlockNoteEditor } from "@blocknote/core";
import type { LensBlock } from "@blocknote/xl-ai/text-lens";
import type { DataUIPart, ToolSet } from "ai";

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
