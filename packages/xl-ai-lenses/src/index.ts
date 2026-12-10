// The entry point `@blocknote/xl-ai-lenses`: a document agent for BlockNote.
// The agent reads and writes a document through the text lens
// (`@blocknote/xl-ai/text-lens`), with a toolkit: the markdown toolkit
// reads and writes the document as markdown.
//
// This entry point has no code for the view of an editor, and no React
// code: a server can use it. The editor side is the entry point
// `@blocknote/xl-ai-lenses/client`. The chat route of a server uses the
// entry point `@blocknote/xl-ai-lenses/server`.
export {
  markdownToolDefinitions,
  markdownToolkitDefinition,
  type ToolNote,
} from "./markdown/definitions/index.js";
export {
  markdownToolImplementations,
  markdownToolkitImplementation,
} from "./markdown/index.js";
export {
  CHANGES_DOCUMENT,
  documentAgentDataSchemas,
  type DocumentAgentDataTypes,
  isDocumentChange,
  type ToolkitDefinition,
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
export type {
  ToolChange,
  ToolImplementation,
  ToolImplementations,
  ToolkitImplementation,
  ToolResult,
  ToolTarget,
} from "./tools/index.js";
