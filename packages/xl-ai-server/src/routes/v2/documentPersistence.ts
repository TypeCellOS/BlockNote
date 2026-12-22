import { Hono } from "hono";

import { jsonOf } from "./requestBody.js";

export const documentPersistenceRoute = new Hono();

/**
 * The documents of the document agent example, each with its branch: the
 * proposal with the open changes of the agent (`@blocknote/xl-ai-lenses`).
 * The route `GET /:id` gives a document to a page, and `PUT /:id` saves it.
 * The two are one value, because an accept changes the two, and a kept
 * review continues only on the document that it was made for. Each person
 * who opens a document loads the same value. The chats are not here: a
 * chat is private, and it has its own store.
 *
 * The last save wins: the example has one writer of a document at a time.
 * Each save has the document and its proposal, thus the stored value is
 * always a pair that belongs together. Two pages that save at the same time
 * overwrite each other (a proposal cannot merge).
 *
 * The store is in the memory of this process: the documents are gone after
 * a restart. An app keeps the proposal in its own store, with the document.
 */
const documents = new Map<string, StoredDocument>();

/**
 * What the server keeps for one document. The server does not read the
 * blocks and the entries: they are JSON of the editor.
 */
type StoredDocument = {
  /** The document without the open changes of the agent. */
  document: unknown[];
  /** The proposal of the document. A document with no request has none. */
  proposal?: object;
};

// The document with its proposal, or `null` if no page saved the document.
documentPersistenceRoute.get("/:id", (c) =>
  c.json(documents.get(c.req.param("id")) ?? null),
);

documentPersistenceRoute.put("/:id", async (c) => {
  const save = saveOf(await c.req.text());
  if (save.error !== undefined) {
    return c.json(
      { error: "The body of the request is not a document with its proposal" },
      400,
    );
  }
  documents.set(c.req.param("id"), save.value);
  return c.body(null, 204);
});

/** The save in the body of a request, or an error for a body without its form. */
function saveOf(
  text: string,
): { error?: undefined; value: StoredDocument } | { error: "not-a-save" } {
  const json = jsonOf(text);
  if (json.error !== undefined) {
    return { error: "not-a-save" };
  }
  const body = json.value;
  if (
    typeof body !== "object" ||
    body === null ||
    !("document" in body) ||
    !Array.isArray(body.document)
  ) {
    return { error: "not-a-save" };
  }
  if (!("proposal" in body)) {
    return { value: { document: body.document } };
  }
  if (!isKeptProposal(body.proposal)) {
    return { error: "not-a-save" };
  }
  return { value: { document: body.document, proposal: body.proposal } };
}

/** The form of a kept proposal (`KeptProposal` of the package): an origin and a log. */
function isKeptProposal(value: unknown): value is object {
  return (
    typeof value === "object" &&
    value !== null &&
    "proposal" in value &&
    typeof value.proposal === "object" &&
    value.proposal !== null &&
    "origin" in value.proposal &&
    Array.isArray(value.proposal.origin) &&
    "entries" in value.proposal &&
    Array.isArray(value.proposal.entries)
  );
}
