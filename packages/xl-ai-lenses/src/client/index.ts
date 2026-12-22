// The entry point `@blocknote/xl-ai-lenses/client`: the document agent in an
// editor. The files of this folder are the same for each mode: the editor
// extension takes a branch (`BranchDefinition`, internal). The code of a mode
// is in its own folder: `proposal/` has the proposal in an editor.
export { AGENT_ATTRIBUTIONS } from "./agentAttributions.js";
export { DocumentAgentAreaMark } from "./areaMark.js";
export type { ReviewArea } from "./branch.js";
export type {
  AgentRequest,
  DecisionResult,
  DocumentAgent,
  DocumentAgentOptions,
  DocumentAgentState,
} from "./documentAgentExtension.js";
export {
  DocumentAgentExtension,
  MarkedViewDocumentAgentExtension,
  type ProposalOptions,
} from "./proposal/index.js";
// For the message type of a chat, and for a chat window: the data parts
// that the editor adds to a message of the user.
export type { DocumentAgentDataTypes } from "../definitions/index.js";
// For a component that gives its chat to `send`: the chat type that the
// compiler requires.
export type { DocumentAgentChat } from "./documentAgentChat.js";
// For the transport of a chat whose server keeps the chat.
export { messagesToSend } from "./messagesToSend.js";
