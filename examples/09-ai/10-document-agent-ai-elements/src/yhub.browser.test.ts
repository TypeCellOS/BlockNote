import { WebsocketProvider } from "@y/websocket";
import * as Y from "@y/y";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { followAttributions, yhubAgentChanges } from "./yhub.js";

// The changes of the agent in YHub, with a fake of the route of the AI
// server and of YHub (`fetch` is replaced). The fake records the
// attributions of each change as YHub does: the user of the write as the
// author, and each extra attribute as `insert:<key>` and `delete:<key>`. As
// the WebSocket of YHub, it can give the change to the tab before the route
// answers.

const options = {
  yhubUrl: "http://yhub.test/api",
  serverUrl: "http://server.test/ai",
  documentId: "doc-1",
  userId: "user-1",
};

afterEach(() => {
  vi.restoreAllMocks();
});

const routeUrl = "http://server.test/ai/v2/document-agent/yhub/changes";
const changesetPath = "/api/changeset/v1/blocknote-document-agent/doc-1";

/** The documents of a tab: "Hello world" in the main document and in the suggestion document. */
function documents(onTestFinished: (fn: () => void) => void) {
  const main = new Y.Doc();
  main.get("t").insert(0, "Hello world");
  const suggestionDoc = new Y.Doc({ isSuggestionDoc: true });
  Y.applyUpdateV2(suggestionDoc, Y.encodeStateAsUpdateV2(main));
  const attributions = Y.createContentMap();
  const renderer = Y.createDiffRenderer(main, suggestionDoc, { attributions });
  const suggestionProvider = new WebsocketProvider(
    "ws://yhub.test/api/ws/v1",
    "blocknote-document-agent/doc-1",
    suggestionDoc,
    { connect: false, disableBc: true },
  );
  onTestFinished(() => {
    suggestionProvider.destroy();
    renderer.destroy();
    suggestionDoc.destroy();
    main.destroy();
  });
  return { main, suggestionDoc, attributions, renderer, suggestionProvider };
}

/**
 * The update of a tool call on the suggestion document: "Hello" becomes
 * "Hi" and "big " comes before "world". It does not change the document.
 */
function agentUpdate(suggestionDoc: Y.Doc) {
  const copy = new Y.Doc({ isSuggestionDoc: true });
  Y.applyUpdateV2(copy, Y.encodeStateAsUpdateV2(suggestionDoc));
  const updates: Uint8Array[] = [];
  copy.on("updateV2", (update: Uint8Array) => {
    updates.push(update);
  });
  copy.transact(() => {
    const text = copy.get("t");
    text.delete(0, 5);
    text.insert(0, "Hi");
    text.insert(3, "big ");
  });
  copy.destroy();
  return updates[0];
}

/**
 * Replaces `fetch` with the fake. `deliver` is the moment when the change
 * comes to the suggestion document of the tab: before the answer of the
 * route (as the WebSocket of YHub can do), or not at all.
 */
function fakeServer(
  tab: ReturnType<typeof documents>,
  {
    deliver,
    routeStatus = 204,
  }: { deliver: "before-answer" | "never"; routeStatus?: number },
) {
  // The tab copied the main document into the branch over the WebSocket
  // (see `openYhubDocuments`): YHub records the user of the tab as the
  // author of that content, and the tab does not have these attributions.
  const recorded = Y.createContentMap();
  Y.insertIntoIdMap(
    recorded.inserts,
    Y.createIdMapFromIdSet(
      Y.createContentIdsFromUpdate(Y.encodeStateAsUpdate(tab.main)).inserts,
      [Y.createContentAttribute("insert", "user-1")],
    ),
  );
  const writes: unknown[] = [];
  /** Records the attributions of a write of the agent, as YHub does. */
  function record(update: Uint8Array, reason: string, promptBy: string) {
    const { inserts, deletes } = Y.createContentIdsFromUpdate(update);
    const extra = [
      ["reason", reason],
      ["promptBy", promptBy],
    ];
    Y.insertIntoIdMap(
      recorded.inserts,
      Y.createIdMapFromIdSet(inserts, [
        Y.createContentAttribute("insert", "document-agent"),
        ...extra.map(([k, v]) => Y.createContentAttribute(`insert:${k}`, v)),
      ]),
    );
    Y.insertIntoIdMap(
      recorded.deletes,
      Y.createIdMapFromIdSet(deletes, [
        Y.createContentAttribute("delete", "document-agent"),
        ...extra.map(([k, v]) => Y.createContentAttribute(`delete:${k}`, v)),
      ]),
    );
  }
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = new URL(hrefOf(input));
    if (url.href === routeUrl && typeof init?.body === "string") {
      if (routeStatus !== 204) {
        return Response.json(
          { error: "YHub did not take the change" },
          {
            status: routeStatus,
          },
        );
      }
      const body = JSON.parse(init.body);
      writes.push(body);
      const update = Uint8Array.fromBase64(body.update);
      record(update, body.reason, body.promptBy);
      if (deliver === "before-answer") {
        Y.applyUpdate(tab.suggestionDoc, update, tab.suggestionProvider);
      }
      return new Response(null, { status: 204 });
    }
    if (url.pathname === changesetPath) {
      return Response.json({
        attributions: Y.encodeContentMap(recorded).toBase64(),
      });
    }
    throw new Error(`The fake has no answer for ${url.href}`);
  });
  return { writes, record };
}

/** The address of a request of `fetch`. */
function hrefOf(input: RequestInfo | URL): string {
  if (input instanceof URL) {
    return input.href;
  }
  if (input instanceof Request) {
    return input.url;
  }
  return input;
}

/** The text of the suggestion document as the renderer shows it, with the authors. */
function rendered(tab: ReturnType<typeof documents>) {
  return tab.suggestionDoc
    .get("t")
    .toDelta({ renderer: tab.renderer })
    .toJSON();
}

/** The IDs of the inserted and of the deleted content of an update. */
function idsOf(update: Uint8Array) {
  const { inserts, deletes } = Y.createContentIdsFromUpdateV2(update);
  const first = (set: typeof inserts) =>
    [...set.clients].flatMap(([client, ranges]) =>
      ranges
        .getIds()
        .map(({ clock }: { clock: number }) => Y.createID(client, clock)),
    )[0];
  return { inserted: first(inserts), deleted: first(deletes) };
}

describe("yhubAgentChanges", () => {
  it("writes the change through the route of the AI server, with the reason and the user of the tab", async ({
    onTestFinished,
  }) => {
    const tab = documents(onTestFinished);
    const { writes } = fakeServer(tab, { deliver: "never" });
    const update = agentUpdate(tab.suggestionDoc);

    await yhubAgentChanges(options, tab).write({
      updateV2: update,
      reason: "Shorter, with a comma.",
    });

    expect(writes).toEqual([
      {
        document: "doc-1",
        branch: "agent-suggestions",
        // The route forwards the update to YHub, which takes V1.
        update: Y.convertUpdateFormatV2ToV1(update).toBase64(),
        reason: "Shorter, with a comma.",
        promptBy: "user-1",
      },
    ]);
    expect(tab.suggestionDoc.get("t").toString()).toBe("Hi big world");
  });

  it("gives the reasons that YHub recorded, for the inserted and for the deleted content", async ({
    onTestFinished,
  }) => {
    const tab = documents(onTestFinished);
    fakeServer(tab, { deliver: "never" });
    const update = agentUpdate(tab.suggestionDoc);
    const changes = yhubAgentChanges(options, tab);

    await changes.write({ updateV2: update, reason: "Shorter." });

    const { inserted, deleted } = idsOf(update);
    expect(changes.reasonsOf(inserted)).toEqual(["Shorter."]);
    expect(changes.reasonsOf(deleted)).toEqual(["Shorter."]);
  });

  it.for(["before-answer", "never"] as const)(
    "shows the agent as the author of the change (the WebSocket brings it: %s)",
    async (deliver, { onTestFinished }) => {
      const tab = documents(onTestFinished);
      fakeServer(tab, { deliver });

      await yhubAgentChanges(options, tab).write({
        updateV2: agentUpdate(tab.suggestionDoc),
        reason: "Shorter.",
      });

      // The deleted "Hello" stays visible as a deletion of the agent, and
      // the copied content of the tab is not a suggestion. The attribution
      // also has the extra attributes of the write.
      const ofAgent = (kind: "insert" | "delete") => ({
        [kind]: ["document-agent"],
        [`${kind}:reason`]: "Shorter.",
        [`${kind}:promptBy`]: "user-1",
      });
      expect(rendered(tab)).toEqual({
        type: "delta",
        children: [
          { type: "insert", insert: "Hello", attribution: ofAgent("delete") },
          { type: "insert", insert: "Hi", attribution: ofAgent("insert") },
          { type: "insert", insert: " " },
          { type: "insert", insert: "big ", attribution: ofAgent("insert") },
          { type: "insert", insert: "world" },
        ],
      });
    },
  );

  it("fails when the route does not write the change, and the suggestion document does not change", async ({
    onTestFinished,
  }) => {
    const tab = documents(onTestFinished);
    fakeServer(tab, { deliver: "never", routeStatus: 502 });

    await expect(
      yhubAgentChanges(options, tab).write({
        updateV2: agentUpdate(tab.suggestionDoc),
        reason: "Shorter.",
      }),
    ).rejects.toThrow("The AI server did not write the change: status 502");
    expect(tab.suggestionDoc.get("t").toString()).toBe("Hello world");
  });
});

describe("followAttributions", () => {
  it("reads the attributions of a change that a different tab wrote: the change comes on the WebSocket without them", async ({
    onTestFinished,
  }) => {
    const tab = documents(onTestFinished);
    const { record } = fakeServer(tab, { deliver: "never" });
    const stop = followAttributions(options, tab);
    onTestFinished(stop);
    const update = agentUpdate(tab.suggestionDoc);

    // The run of a different tab: YHub records the change, and its
    // WebSocket gives the change to this tab. YHub has it as a V1 update.
    const fromYhub = Y.convertUpdateFormatV2ToV1(update);
    record(fromYhub, "Shorter.", "user-2");
    Y.applyUpdate(tab.suggestionDoc, fromYhub, tab.suggestionProvider);
    await vi.waitFor(() => {
      expect(JSON.stringify(rendered(tab))).toContain(
        '"insert":["document-agent"]',
      );
    });

    const changes = yhubAgentChanges(options, tab);
    const { inserted, deleted } = idsOf(update);
    expect(changes.reasonsOf(inserted)).toEqual(["Shorter."]);
    expect(changes.reasonsOf(deleted)).toEqual(["Shorter."]);
  });

  it("does not read for a change that does not come on the WebSocket", async ({
    onTestFinished,
  }) => {
    const tab = documents(onTestFinished);
    fakeServer(tab, { deliver: "never" });
    const stop = followAttributions(options, tab);
    onTestFinished(stop);
    const reads = vi.mocked(globalThis.fetch);

    tab.main.get("t").insert(0, "A ");
    await new Promise((resolve) => setTimeout(resolve, 300));

    expect(reads).not.toHaveBeenCalled();
  });
});
