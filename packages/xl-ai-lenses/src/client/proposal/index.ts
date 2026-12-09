/**
 * The proposal in an editor: the editor extension with the branch for the
 * proposal (`DocumentAgentExtension`). The display of the changes as
 * suggestion marks is internal: an app uses the extension, which keeps the
 * display and the review together. The proposal as data is in the folder
 * `proposal/` of the package.
 *
 * The package has two displays, each in its own folder with a README:
 * `netDifference/` (the display of `DocumentAgentExtension`) and
 * `markedView/` (experimental, the display of
 * `MarkedViewDocumentAgentExtension`). `LOOKS.md` compares what a user sees.
 *
 * The API of this folder for the other folders: they import only this
 * file. The other files export more only for the files of this folder and
 * for their unit tests.
 */
export { DocumentAgentAreaMark } from "./areaMark.js";
export {
  DocumentAgentExtension,
  MarkedViewDocumentAgentExtension,
  type ProposalOptions
} from "./branch.js";

// TODO YED: review files in this proposal dir