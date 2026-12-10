/**
 * The machinery of the tools of the agent for each toolkit: the run of a
 * tool call on a target (`ToolTarget`), the types of the implementation of
 * a tool and of a toolkit (`ToolkitImplementation`), and what the agent
 * knows of the document (`seenIn`). The tools of a toolkit are in
 * its folder (for example `markdown`). The target of a branch is in the
 * folder of the branch (`proposal/target.ts`).
 *
 * The API of this folder for the other folders: they import only this
 * file. The other files export more only for the files of this folder and
 * for their unit tests.
 */
export { hashText } from "./hash.js";
export { runChatToolCall } from "./runChatToolCall.js";
export { runToolCall } from "./runToolCall.js";
export { seenIn } from "./seen.js";
export type {
  ToolChange,
  ToolImplementation,
  ToolImplementations,
  ToolkitImplementation,
  ToolResult,
  ToolTarget,
} from "./tool.js";
