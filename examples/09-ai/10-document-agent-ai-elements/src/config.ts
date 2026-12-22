import {
  DocumentAgentExtension,
  MarkedViewDocumentAgentExtension,
} from "@blocknote/xl-ai-lenses/client";

import { addressPart } from "./address.js";
import { getEnv } from "./getEnv.js";

// The settings of the page: the addresses of the servers, and the mode and
// the display from the address of the page.

export const BASE_URL =
  getEnv("BLOCKNOTE_AI_SERVER_BASE_URL") || "https://localhost:3000/ai";

/** The YHub API of the Yjs mode. The AI server must use the same YHub. */
export const YHUB_URL: string | undefined = getEnv("BLOCKNOTE_YHUB_URL");

/**
 * The modes of the example: where the open changes of the agent are. The
 * two modes have the same page.
 *
 * - `proposal`: the changes of the agent are a proposal, that the AI server
 *   keeps with the document.
 * - `yjs`: the document is a document of Yjs 14 in YHub, and the changes
 *   of the agent are in its suggestion document.
 */
export type Mode = "proposal" | "yjs";

/** The mode of the example, from the address (`?mode=yjs`). Else the proposal mode. */
export const MODE: Mode = addressPart("mode") === "yjs" ? "yjs" : "proposal";

/**
 * True with `?direct=true`: each change of the agent goes into the
 * document at once (the option `acceptAtOnce` of the extension), in each
 * mode. Else the changes are suggestions that the user accepts or rejects:
 * the review.
 */
export const DIRECT = addressPart("direct") === "true";

/**
 * The display of the suggestions of the proposal mode, from the address.
 * With `?display=marked-view`, the editor shows the marked view
 * (experimental): a suggestion stays from the tool call that made it to a
 * decision. Else the editor shows the net difference of the document and
 * the changes.
 */
export const DISPLAY =
  addressPart("display") === "marked-view" ? "marked-view" : "net-difference";

/** The document agent extension of the proposal mode. */
export const AgentExtension =
  DISPLAY === "marked-view"
    ? MarkedViewDocumentAgentExtension
    : DocumentAgentExtension;

/**
 * The ID of a document in its store (the AI server or YHub). Each mode has
 * its own documents, and so have the direct mode and each display: a
 * review that was kept with one display cannot continue with the other,
 * and the direct mode would accept each kept change at once.
 */
export function storedDocumentId(documentId: string): string {
  const space = DIRECT ? "direct" : DISPLAY;
  return `${MODE}-${space}-${documentId}`;
}

/** The documents of the proposal mode on the AI server (see `documentStore.ts`). */
export const DOCUMENTS_URL = `${BASE_URL}/v2/document-agent/documents`;

/** The chats on the server (see `chatStore.ts`). */
export const CHATS_URL = `${BASE_URL}/v2/document-agent/chats`;

/** The user of this tab in the Yjs mode: a new one for each load of the page. */
const userNumber = crypto.randomUUID().slice(0, 8);
export const YJS_USER = {
  id: `user-${userNumber}`,
  name: `User ${userNumber.slice(0, 4)}`,
  color: "#2a7ab0",
};
