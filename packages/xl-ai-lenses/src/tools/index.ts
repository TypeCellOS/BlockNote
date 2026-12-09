/**
 * The implementations of the tools of the agent, and what a tool call works
 * on (`ToolTarget`): here the base, the document itself. The target of a
 * branch is in the folder of the branch (`proposal/target.ts`).
 *
 * The API of this folder for the other folders: they import only this
 * file. The other files export more only for the files of this folder and
 * for their unit tests.
 */
export { createBaseTarget } from "./baseTarget.js";
export type { DocumentAgentChat } from "./documentAgentChat.js";
export { markdownTools } from "./markdownTools.js";
export { messagesToSend } from "./messagesToSend.js";
export { runChatToolCall } from "./runChatToolCall.js";
export { type AgentSelection, selectionPart } from "./selection.js";
export {
  type RequestPart,
  sendMessageWithDocument,
} from "./sendMessageWithDocument.js";
export type {
  ToolChange,
  ToolImplementation,
  ToolImplementations,
  ToolResult,
  ToolTarget,
} from "./tool.js";
