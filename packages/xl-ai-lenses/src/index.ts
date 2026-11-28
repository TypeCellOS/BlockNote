// The entry point `@blocknote/xl-ai-lenses`: a document agent for BlockNote.
// The agent reads and writes a document as markdown, through the text lens
// (`@blocknote/xl-ai/text-lens`).
//
// This entry point has no code for the view of an editor, and no React
// code: a server can use it. The editor side is the entry point
// `@blocknote/xl-ai-lenses/client`. The chat route of a server uses the
// entry point `@blocknote/xl-ai-lenses/route`.
export { markdownToolkit } from "./toolkit/index.js";
export { markdownToolDefinitions, type ToolNote } from "./definitions/index.js";
export {
  type Batch,
  type BatchSource,
  createProposal,
  createProposalTarget,
  type Proposal,
  proposalChanges,
  proposalDocument,
  type ProposalSchema,
  withBatch,
} from "./proposal/index.js";
export {
  createBaseTarget,
  markdownTools,
  runChatToolCall,
  sendMessageWithDocument,
  type ToolCallRecord,
  type ToolChange,
  type ToolImplementation,
  type ToolImplementations,
  type ToolResult,
  type ToolTarget,
} from "./tools/index.js";
