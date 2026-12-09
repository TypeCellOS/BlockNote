/**
 * The definitions of the tools of the agent: what the model gets for each
 * tool, and the text of each result. This folder has no code of an editor:
 * the chat route of a server and the editor use the same definitions.
 *
 * The API of this folder for the other folders: they import only this
 * file.
 */
export { CHANGES_DOCUMENT, isDocumentChange } from "./documentChange.js";
export { markdownToolDefinitions, type ToolNote } from "./markdownTools.js";
export {
  convertDocumentAgentDataPart,
  documentAgentDataSchemas,
  type DocumentAgentDataTypes,
  type DocumentPart,
  isDocumentPart,
} from "./requestData.js";
