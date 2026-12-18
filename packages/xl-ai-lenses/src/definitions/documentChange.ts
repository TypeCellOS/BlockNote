import type { DynamicToolUIPart, ToolUIPart } from "ai";

/**
 * The mark of a tool that changes the document. Put it into the definition
 * of the tool: `tool({ ..., metadata: CHANGES_DOCUMENT })` of the AI SDK.
 * The AI SDK gives the metadata of a tool to each call of the tool (the
 * field `toolMetadata` of the part), also while the model writes the input
 * of the call. Thus a UI can show that the agent edits the document (see
 * `isDocumentChange`): the AI menu shows "Editing…". A tool without the mark,
 * for example a read or a web search, does not edit.
 */
export const CHANGES_DOCUMENT = { blocknote: { changesDocument: true } };

/** True for a call of a tool with the mark `CHANGES_DOCUMENT`. */
export function isDocumentChange(part: ToolUIPart | DynamicToolUIPart) {
  const mark = part.toolMetadata?.blocknote;
  return (
    typeof mark === "object" &&
    mark !== null &&
    "changesDocument" in mark &&
    mark.changesDocument === true
  );
}
