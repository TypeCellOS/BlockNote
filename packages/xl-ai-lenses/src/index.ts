// The entry point `@blocknote/xl-ai-lenses`: a document agent for BlockNote.
// The agent reads and writes a document as markdown, through the text lens
// (`@blocknote/xl-ai/text-lens`).
//
// This entry point has no code for the view of an editor, and no React
// code: a server can use it. The editor side is the entry point
// `@blocknote/xl-ai-lenses/client`. The chat route of a server uses the
// entry point `@blocknote/xl-ai-lenses/route`.
export { markdownToolkit } from "./toolkit/index.js";
export {
  CHANGES_DOCUMENT,
  convertDocumentAgentDataPart,
  documentAgentDataSchemas,
  type DocumentAgentDataTypes,
  isDocumentChange,
  markdownToolDefinitions,
  type ToolNote,
} from "./definitions/index.js";
export {
  createProposal,
  createProposalEditor,
  createProposalTarget,
  type Entry,
  forkPoint,
  hasOpenChanges,
  type KeptProposal,
  type Proposal,
  proposalChanges,
  type ProposalSchema,
  withEntry,
} from "./proposal/index.js";
export {
  markdownTools,
  messagesToSend,
  runChatToolCall,
  type ToolChange,
  type ToolImplementation,
  type ToolImplementations,
  type ToolResult,
  type ToolTarget,
} from "./tools/index.js";
