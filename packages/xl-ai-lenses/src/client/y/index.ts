// The entry point `@blocknote/xl-ai-lenses/y`: the document agent on a
// document of Yjs 14. The changes of the agent are suggestions in a
// suggestion document, and the review uses the decisions of Yjs.
export {
  addAgentAttributions,
  type AgentChanges,
  localAgentChanges,
} from "./agentChanges.js";
export { YjsDocumentAgentExtension, type YjsOptions } from "./branch.js";
