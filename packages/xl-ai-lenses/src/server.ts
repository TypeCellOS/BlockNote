// The entry point `@blocknote/xl-ai-lenses/server`: what the chat route of
// a server needs for the document agent of an editor. The editor runs the
// tool calls of the agent, thus this entry point has no code of an editor:
// it imports only the AI SDK and Zod. It has the definitions of the
// markdown toolkit (what the model gets), the data parts of a request, and
// what a server can know of a kept proposal without an editor.
export {
  markdownToolDefinitions,
  markdownToolkitDefinition,
} from "./markdown/definitions/index.js";
export {
  CHANGES_DOCUMENT,
  documentAgentDataSchemas,
  type DocumentAgentDataTypes,
  type ToolkitDefinition,
} from "./definitions/index.js";
export { hasOpenChanges } from "./proposal/log.js";
