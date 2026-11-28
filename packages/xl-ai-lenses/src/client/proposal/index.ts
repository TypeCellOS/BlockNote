/**
 * The proposal in an editor: the branch of the editor extension for the
 * proposal (`DocumentAgentExtension`), and the display of the changes of a
 * proposal as suggestion marks. The proposal as data is in the folder
 * `proposal/` of the package.
 *
 * The API of this folder for the other folders: they import only this
 * file. The other files export more only for the files of this folder and
 * for their unit tests.
 */
export { DocumentAgentExtension } from "./branch.js";
export { clearProposal, mainDocumentOf, showProposal } from "./display.js";
export { DocumentAgentSuggestionMarks } from "./suggestionMarks.js";
