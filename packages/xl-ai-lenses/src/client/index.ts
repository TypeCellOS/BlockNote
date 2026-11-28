// The entry point `@blocknote/xl-ai-lenses/client`: the document agent in an
// editor. The files of this folder are the same for each mode: the editor
// extension takes a branch (`BranchDefinition`, internal). The code of a mode
// is in its own folder: `proposal/` has the proposal in an editor.
export type { DocumentAgentState } from "./documentAgentExtension.js";
export {
  clearProposal,
  DocumentAgentExtension,
  DocumentAgentSuggestionMarks,
  mainDocumentOf,
  showProposal,
} from "./proposal/index.js";
