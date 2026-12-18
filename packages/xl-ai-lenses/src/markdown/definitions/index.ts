/**
 * The definitions of the markdown toolkit: what the model gets (the tools,
 * the instructions, and the texts of the data parts of a request). This
 * folder has no code of an editor: the chat route of a server loads it
 * (the entry point `./server`).
 *
 * The API of this folder for the other folders: they import only this
 * file.
 */
export { markdownToolkitDefinition } from "./markdownToolkit.js";
export { markdownToolDefinitions, type ToolNote } from "./markdownTools.js";
