import * as Y from "@y/y";
import { describe, expect } from "vite-plus/test";

import { localAgentChanges } from "./agentChanges.js";

// The changes of the agent for an app that keeps the attributions itself.
// The tests use Y.Docs with one text, without an editor.

/**
 * A suggestion document with the text "Hello world", and the changes of the
 * agent in attributions that the test keeps.
 */
function documents() {
  const main = new Y.Doc();
  main.get("text").insert(0, "Hello world");
  const suggestionDoc = new Y.Doc({ isSuggestionDoc: true });
  Y.applyUpdateV2(suggestionDoc, Y.encodeStateAsUpdateV2(main));
  const local = localAgentChanges(suggestionDoc, Y.createContentMap(), "agent");
  return { suggestionDoc, local };
}

/**
 * The update of a tool call on the suggestion document: "Hello" becomes
 * "Hi". It does not change the document.
 */
function agentUpdate(suggestionDoc: Y.Doc): Uint8Array {
  const copy = new Y.Doc({ isSuggestionDoc: true });
  Y.applyUpdateV2(copy, Y.encodeStateAsUpdateV2(suggestionDoc));
  const updates: Uint8Array[] = [];
  copy.on("updateV2", (update: Uint8Array) => {
    updates.push(update);
  });
  copy.transact(() => {
    copy.get("text").delete(0, 5);
    copy.get("text").insert(0, "Hi");
  });
  copy.destroy();
  return updates[0];
}

/** The ID of the first inserted item and of the first deleted item of an update. */
function idsOf(update: Uint8Array) {
  const { inserts, deletes } = Y.createContentIdsFromUpdateV2(update);
  function first(set: typeof inserts) {
    return [...set.clients].flatMap(([client, ranges]) =>
      ranges
        .getIds()
        .map(({ clock }: { clock: number }) => Y.createID(client, clock)),
    )[0];
  }
  return { inserted: first(inserts), deleted: first(deletes) };
}

describe("localAgentChanges", () => {
  it("writes the change into the suggestion document, and gives its reason for the inserted and for the deleted content", async () => {
    const { suggestionDoc, local } = documents();
    const update = agentUpdate(suggestionDoc);

    await local.write({ updateV2: update, reason: "Shorter." });

    expect(suggestionDoc.get("text").toString()).toBe("Hi world");
    const { inserted, deleted } = idsOf(update);
    expect(local.reasonsOf(inserted)).toEqual(["Shorter."]);
    expect(local.reasonsOf(deleted)).toEqual(["Shorter."]);
  });

  it("gives no reason for a tool call without a reason", async () => {
    const { suggestionDoc, local } = documents();
    const update = agentUpdate(suggestionDoc);

    await local.write({ updateV2: update, reason: "" });

    const { inserted } = idsOf(update);
    expect(local.reasonsOf(inserted)).toEqual([]);
  });

  it("gives the renderer the agent as the author of the change", async ({
    onTestFinished,
  }) => {
    const main = new Y.Doc();
    main.get("text").insert(0, "Hello world");
    const suggestionDoc = new Y.Doc({ isSuggestionDoc: true });
    Y.applyUpdateV2(suggestionDoc, Y.encodeStateAsUpdateV2(main));
    const attributions = Y.createContentMap();
    const renderer = Y.createDiffRenderer(main, suggestionDoc, {
      attributions,
    });
    onTestFinished(() => renderer.destroy());
    const local = localAgentChanges(suggestionDoc, attributions, "agent");

    await local.write({
      updateV2: agentUpdate(suggestionDoc),
      reason: "Shorter.",
    });

    expect(suggestionDoc.get("text").toDelta({ renderer }).toJSON()).toEqual({
      type: "delta",
      children: [
        {
          type: "insert",
          insert: "Hello",
          attribution: { delete: ["agent"] },
        },
        { type: "insert", insert: "Hi", attribution: { insert: ["agent"] } },
        { type: "insert", insert: " world" },
      ],
    });
  });
});
