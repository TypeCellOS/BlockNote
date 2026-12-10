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
 * The modes of the example. The three modes have the same page.
 *
 * - `review`: the changes of the agent are suggestions in a proposal, that
 *   the user accepts or rejects. The AI server keeps the document with its
 *   proposal.
 * - `direct`: each change of the agent goes into the document at once (the
 *   option `acceptAtOnce` of the extension).
 * - `yjs`: the document is a document of Yjs 14 in YHub, and the changes
 *   of the agent are suggestions in its suggestion document.
 */
export type Mode = "review" | "direct" | "yjs";

/** The mode of the example, from the address (`?mode=`). */
export const MODE = modeOf(addressPart("mode"));

/** The mode of a value of the address. An address without a mode has the review mode. */
function modeOf(value: string | undefined): Mode {
  if (value === "direct" || value === "yjs") {
    return value;
  }
  return "review";
}

/**
 * The display of the suggestions of the review mode, from the address.
 * With `?display=marked-view`, the editor shows the marked view
 * (experimental): a suggestion stays from the tool call that made it to a
 * decision. Else the editor shows the net difference of the document and
 * the changes.
 */
export const DISPLAY =
  addressPart("display") === "marked-view" ? "marked-view" : "net-difference";

/** The document agent extension of the review mode and of the direct mode. */
export const AgentExtension =
  DISPLAY === "marked-view"
    ? MarkedViewDocumentAgentExtension
    : DocumentAgentExtension;

/**
 * The address of a document of the review mode or of the direct mode on
 * the AI server. Each mode has its own documents, and the display is in the
 * ID of the review mode too: a review that was kept with one display
 * cannot continue with the other, and the direct mode never opens a review.
 */
export function documentUrlOf(documentId: string): string {
  const space = MODE === "direct" ? "direct" : DISPLAY;
  return `${BASE_URL}/v2/document-agent/documents/${space}-${documentId}`;
}

/** The chats on the server (see `chatStore.ts`). */
export const CHATS_URL = `${BASE_URL}/v2/document-agent/chats`;

/** The user of this tab in the Yjs mode: a new one for each load of the page. */
const userNumber = crypto.randomUUID().slice(0, 8);
export const YJS_USER = {
  id: `user-${userNumber}`,
  name: `User ${userNumber.slice(0, 4)}`,
  color: "#2a7ab0",
};
