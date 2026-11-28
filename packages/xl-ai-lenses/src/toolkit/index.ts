/**
 * The agent without an editor: the default set of tools with its
 * instructions, for the model call of an app. This folder has no code of an
 * editor, as the folder `definitions`.
 *
 * The API of this folder for the other folders: they import only this
 * file.
 */
export { markdownToolkit } from "./markdownToolkit.js";
