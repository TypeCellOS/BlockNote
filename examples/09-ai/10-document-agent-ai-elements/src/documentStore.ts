import type { PartialBlock } from "@blocknote/core";
import type { KeptProposal } from "@blocknote/xl-ai-lenses";

import { fetchAnswer } from "./fetchAnswer.js";

// A document of the review mode or of the direct mode on the BlockNote AI
// server, with its branch: the proposal with the open changes of the agent.
// The last save wins: the example has one writer of the document at a time,
// and two pages that save at the same time overwrite each other. The chat
// is not here: a chat is private, and the review belongs to the document.

/**
 * What the page saves, as one value: the document, and the proposal of
 * that document.
 *
 * It is one value because the two belong together. An accept of the user
 * changes the document and the proposal, and a kept review continues only
 * on the document that it was made for. With two values, one write can
 * arrive without the other: the review then cannot continue.
 */
export type StoredDocument = {
  /** The document without the open changes of the agent (`agent.mainDocument()`). */
  document: PartialBlock<any, any, any>[];
  /** The proposal of the document. A document with no request has none. */
  proposal?: KeptProposal;
};

/**
 * The document at this address with its proposal (`undefined` if the
 * server has none), or `network-error` if the request did not arrive.
 * Throws for an answer of the server that the page does not expect: a
 * fault of the server.
 */
export async function loadDocument(
  url: string,
): Promise<
  | { error?: undefined; document: StoredDocument | undefined }
  | { error: "network-error" }
> {
  const answer = await fetchAnswer(url);
  if (answer.error !== undefined) {
    return answer;
  }
  if (!answer.response.ok) {
    throw new Error(
      `The document did not load: status ${answer.response.status}`,
    );
  }
  // Only the document route writes this form, from the saves of this page.
  const stored = (await answer.response.json()) as StoredDocument | null;
  return { document: stored ?? undefined };
}

/**
 * Saves the document with its proposal, one save at a time: the server
 * keeps the last save, thus the saves must arrive in their sequence. A
 * save that does not arrive (the server does not answer, or the browser is
 * offline) is no problem: each save has the full document and proposal,
 * thus the next save also sends that change. An answer that the page does
 * not expect is a fault of the server: the save then throws, and each
 * later save too.
 *
 * Returns the function that saves a value. Its promise gives true when the
 * server has the value, and false if the save did not arrive.
 */
export function createDocumentSaver(
  url: string,
): (value: StoredDocument) => Promise<boolean> {
  /** The last save. The next save starts after it ended. */
  let last: Promise<boolean> = Promise.resolve(true);

  /** Sends one value, and gives true if the server has it. */
  async function put(value: StoredDocument): Promise<boolean> {
    const answer = await fetchAnswer(url, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(value),
    });
    if (answer.error !== undefined) {
      return false;
    }
    if (!answer.response.ok) {
      throw new Error(
        `The document did not save: status ${answer.response.status}`,
      );
    }
    return true;
  }

  return function save(value: StoredDocument): Promise<boolean> {
    last = last.then(() => put(value));
    return last;
  };
}
