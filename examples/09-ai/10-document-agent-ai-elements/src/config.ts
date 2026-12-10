import {
  DocumentAgentExtension,
  MarkedViewDocumentAgentExtension,
} from "@blocknote/xl-ai-lenses/client";

import { getEnv } from "./getEnv.js";

// The settings of the page: the address of the BlockNote AI server, and the
// mode and the display from the address of the page.

export const BASE_URL =
  getEnv("BLOCKNOTE_AI_SERVER_BASE_URL") || "https://localhost:3000/ai";

/**
 * The mode of the example, from the address. With `?mode=direct`, each
 * change of the agent goes into the document at once (the option
 * `acceptAtOnce` of the extension). Else the changes are suggestions that
 * the user accepts or rejects. The two modes have the same page.
 */
export const DIRECT =
  new URLSearchParams(window.location.search).get("mode") === "direct";

/**
 * The display of the suggestions, from the address. With
 * `?display=marked-view`, the editor shows the marked view (experimental):
 * a suggestion stays from the tool call that made it to a decision. Else
 * the editor shows the net difference of the document and the changes.
 */
const DISPLAY =
  new URLSearchParams(window.location.search).get("display") === "marked-view"
    ? "marked-view"
    : "net-difference";

export const AgentExtension =
  DISPLAY === "marked-view"
    ? MarkedViewDocumentAgentExtension
    : DocumentAgentExtension;

/**
 * The document of the example on the server, with its open changes. Each
 * person who opens the example gets it. Each mode has its own document, and
 * the display is in the ID of the review mode too: a review that was kept
 * with one display cannot continue with the other, and the direct mode
 * never opens a review.
 */
const DOCUMENT_ID = DIRECT
  ? "document-agent-example-direct"
  : `document-agent-example-${DISPLAY}`;
export const DOCUMENT_URL = `${BASE_URL}/v2/document-agent/documents/${DOCUMENT_ID}`;

/** The chats on the server (see `chatStore.ts`). */
export const CHATS_URL = `${BASE_URL}/v2/document-agent/chats`;
