// The entry point `@blocknote/xl-ai-lenses/route`: what the chat route of a
// server needs for the document agent of an editor. The editor runs the
// tool calls of the agent, thus this entry point has no code of an editor:
// it imports only the AI SDK and Zod. It also has what a server can know of
// a kept proposal without an editor.
export { markdownToolkit } from "./toolkit/index.js";
export {
  CHANGES_DOCUMENT,
  convertDocumentAgentDataPart,
  documentAgentDataSchemas,
  type DocumentAgentDataTypes,
  markdownToolDefinitions,
} from "./definitions/index.js";
export { hasOpenChanges } from "./proposal/log.js";
