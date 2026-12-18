import { markdownFormat } from "@blocknote/xl-ai/text-lens";

import type { ToolkitImplementation } from "../tools/index.js";
import type { markdownToolDefinitions } from "./definitions/index.js";
import { markdownToolImplementations } from "./markdownTools.js";

/**
 * The implementation of the markdown toolkit: the part that the editor
 * runs. That is the implementations of the markdown tools, and markdown as
 * the format of the blocks of a selection. The document agent extension
 * takes it:
 * `DocumentAgentExtension({ toolkit: markdownToolkitImplementation })`.
 * The model gets the definition of the same toolkit
 * (`markdownToolkitDefinition`).
 */
export const markdownToolkitImplementation: ToolkitImplementation<
  typeof markdownToolDefinitions
> = {
  tools: markdownToolImplementations,
  source: (editor, blocks) => markdownFormat.serialize(editor, blocks).trim(),
};
