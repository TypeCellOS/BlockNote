import type { PartialBlock } from "@blocknote/core";
import type { KeptProposal } from "@blocknote/xl-ai-lenses";

import { fetchAnswer } from "./fetchAnswer.js";

// The document of the example on the BlockNote AI server, with its branch:
// the proposal with the open changes of the agent. The last save wins: the
// example has one writer of the document at a time, and two pages that save
// at the same time overwrite each other. The chat is not here: a chat is
// private, and the review belongs to the document.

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
 */
export function createDocumentSaver(url: string) {
  /** True if the last save did not arrive: the server does not have the newest change. */
  let unsaved = false;
  /** True after `saveLast`: the saver takes no value after that one. */
  let closed = false;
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
      unsaved = true;
      return false;
    }
    if (!answer.response.ok) {
      throw new Error(
        `The document did not save: status ${answer.response.status}`,
      );
    }
    unsaved = false;
    return true;
  }

  /** Sends the value after the save before it. */
  function enqueue(value: StoredDocument): Promise<boolean> {
    last = last.then(() => put(value));
    return last;
  }

  return {
    /**
     * Saves the value. The promise gives true when the server has the
     * value, and false if the save did not arrive, or after `saveLast`.
     */
    async save(value: StoredDocument): Promise<boolean> {
      return !closed && enqueue(value);
    },
    /**
     * Saves the value as the last value of this page, for a page that then
     * loads again: a change of the editor during the save cannot replace
     * it. If the save does not arrive, the page saves again as before.
     */
    async saveLast(value: StoredDocument): Promise<boolean> {
      closed = true;
      const saved = await enqueue(value);
      closed = saved;
      return saved;
    },
    /** True if the last save did not arrive. */
    hasUnsavedChange(): boolean {
      return unsaved;
    },
  };
}
