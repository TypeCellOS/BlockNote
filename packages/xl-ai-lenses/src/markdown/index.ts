/**
 * The markdown toolkit: the agent reads and changes the document as
 * markdown, through the text lens. The folder `definitions` has what the
 * model gets (the tools, the instructions, the texts of the data parts): a
 * chat route loads only that folder. This folder has the part that the
 * editor runs.
 *
 * The API of this folder for the other folders: they import only this
 * file, or `definitions/index.ts` for the definitions.
 */
export { markdownToolkitImplementation } from "./markdownToolkit.js";
export { markdownToolImplementations } from "./markdownTools.js";
