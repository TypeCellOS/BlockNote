import * as Y from "@y/y";
import { describe, expect, it } from "vite-plus/test";

import { agentReasons, withReason } from "./reasons.js";

// The reasons of the agent as data in the branch: the update of a write has
// the entry of its tool call, and the branch gives the reason of each item of
// the change.

/** A suggestion document with "Hello world". */
function suggestionDocument() {
  const suggestionDoc = new Y.Doc({ isSuggestionDoc: true });
  suggestionDoc.get("text").insert(0, "Hello world");
  return suggestionDoc;
}

/**
 * The update of a tool call on the suggestion document: "Hello" becomes
 * "Hi". It does not change the document.
 */
function agentUpdate(suggestionDoc: Y.Doc): Uint8Array {
  const copy = new Y.Doc({ isSuggestionDoc: true });
  Y.applyUpdateV2(copy, Y.encodeStateAsUpdateV2(suggestionDoc));
  const before = Y.encodeStateVector(copy);
  copy.get("text").delete(0, 5);
  copy.get("text").insert(0, "Hi");
  const update = Y.encodeStateAsUpdateV2(copy, before);
  copy.destroy();
  return update;
}

/** The first inserted item and the first deleted item of an update. */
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

describe("withReason and agentReasons", () => {
  it("gives the reason of a write for its inserted and for its deleted content", () => {
    const suggestionDoc = suggestionDocument();
    const update = agentUpdate(suggestionDoc);

    Y.applyUpdateV2(suggestionDoc, withReason(update, "call-1", "Shorter."));

    expect(suggestionDoc.get("text").toString()).toBe("Hi world");
    const { inserted, deleted } = idsOf(update);
    const reasonsOf = agentReasons(suggestionDoc);
    expect(reasonsOf(inserted)).toEqual(["Shorter."]);
    expect(reasonsOf(deleted)).toEqual(["Shorter."]);
  });

  it("gives no reason for a tool call without a reason", () => {
    const suggestionDoc = suggestionDocument();
    const update = agentUpdate(suggestionDoc);

    Y.applyUpdateV2(suggestionDoc, withReason(update, "call-1", ""));

    expect(agentReasons(suggestionDoc)(idsOf(update).inserted)).toEqual([]);
  });

  it("gives a replica the reason with the change: the entry is in the update of the write", () => {
    const suggestionDoc = suggestionDocument();
    const replica = new Y.Doc({ isSuggestionDoc: true });
    Y.applyUpdateV2(replica, Y.encodeStateAsUpdateV2(suggestionDoc));
    const update = agentUpdate(suggestionDoc);

    Y.applyUpdateV2(replica, withReason(update, "call-1", "Shorter."));

    expect(agentReasons(replica)(idsOf(update).inserted)).toEqual(["Shorter."]);
  });
});
