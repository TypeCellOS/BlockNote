/**
 * The definitions of the document agent that are the same for each
 * toolkit: the data parts of a request, the read of the document, the
 * mark of the tools that change the document, and the type of the
 * definition of a toolkit. This folder has no code of an editor: the chat
 * route of a server and the editor use the same definitions. The
 * definitions of a toolkit are in its folder (for example
 * `markdown/definitions`).
 *
 * The API of this folder for the other folders: they import only this
 * file.
 */
export {
  documentAgentDataSchemas,
  type DocumentAgentDataTypes,
  type DocumentPart,
  documentRead,
  isDocumentPart,
} from "./dataParts.js";
export { CHANGES_DOCUMENT, isDocumentChange } from "./documentChange.js";
export type { ToolkitDefinition } from "./toolkitDefinition.js";
