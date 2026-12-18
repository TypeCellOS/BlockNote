import { describe, expect } from "vite-plus/test";

import { documentPersistenceRoute } from "./documentPersistence.js";

// The routes for the document of an app with its branch (the proposal).
// The store is in the memory of the module, thus each test uses its own ID
// of a document.

const document = [{ id: "block-1", type: "paragraph", content: "Text" }];
const edited = [{ id: "block-1", type: "paragraph", content: "New text" }];
const proposal = { proposal: { origin: document, entries: [] } };

function load(id: string) {
  return documentPersistenceRoute.request(`/${id}`);
}

function save(id: string, body: unknown) {
  return documentPersistenceRoute.request(`/${id}`, {
    method: "PUT",
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("the document routes of the document agent", () => {
  it("gives null for a document that no page saved", async () => {
    const response = await load("unknown");

    expect(response.status).toBe(200);
    expect(await response.json()).toBeNull();
  });

  it("saves a document with its proposal, and gives them", async () => {
    const saved = await save("new", { document, proposal });

    expect(saved.status).toBe(204);
    expect(await (await load("new")).json()).toEqual({ document, proposal });
  });

  it("saves a document that has no proposal", async () => {
    const saved = await save("no-proposal", { document });

    expect(saved.status).toBe(204);
    expect(await (await load("no-proposal")).json()).toEqual({ document });
  });

  it("keeps the last save: it replaces the document and the proposal of the save before it", async () => {
    await save("last", { document });
    await save("last", { document: edited, proposal });

    expect(await (await load("last")).json()).toEqual({
      document: edited,
      proposal,
    });
  });

  it("removes the proposal of a document with a save that has no proposal", async () => {
    await save("review-ended", { document, proposal });

    await save("review-ended", { document: edited });

    expect(await (await load("review-ended")).json()).toEqual({
      document: edited,
    });
  });

  it("keeps the documents of two IDs apart", async () => {
    await save("one", { document });
    await save("two", { document: edited });

    expect(await (await load("one")).json()).toEqual({ document });
    expect(await (await load("two")).json()).toEqual({ document: edited });
  });

  it("answers 400 for a body that is not a document with its proposal, and saves nothing", async () => {
    const wrong = [
      "not JSON",
      // No document.
      { proposal },
      { document: "Text" },
      // A proposal without its log.
      { document, proposal: { proposal: { origin: document } } },
      // A proposal without its first document.
      { document, proposal: { proposal: { entries: [] } } },
    ];

    for (const body of wrong) {
      expect((await save("wrong", body)).status).toBe(400);
    }
    expect(await (await load("wrong")).json()).toBeNull();
  });
});
