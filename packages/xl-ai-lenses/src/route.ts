// The entry point `@blocknote/xl-ai-lenses/route`: what the chat route of a
// server needs for the document agent of an editor. The editor runs the
// tool calls of the agent, thus this entry point has no code of an editor:
// it imports only the AI SDK and Zod.
export { markdownToolkit } from "./toolkit/index.js";
export { markdownToolDefinitions } from "./definitions/index.js";
