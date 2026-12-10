import { WebsocketProvider } from "@y/websocket";
import * as Y from "@y/y";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { followAttributions, yhubAgentChanges } from "./yhub.js";

// The changes of the agent in YHub. The providers of a tab do not connect:
// a test sees what a provider would send to YHub (each update of its Y.Doc
// whose origin is not the provider). For `followAttributions`, a fake of
// YHub replaces `fetch`. It records the attributions of each change as YHub
// does: the user of the connection as the author, and each custom
// attribution of the connection as `insert:<key>` and `delete:<key>`.

const options = {
  yhubUrl: "http://yhub.test/api",
  documentId: "doc-1",
  userId: "user-1",
};

afterEach(() => {
  vi.restoreAllMocks();
});

const changesetPath = "/api/changeset/v1/blocknote-document-agent/doc-1";

/**
 * The documents of a tab: "Hello world" in the main document, in the
 * suggestion document, and in the replica of the connection of the agent.
 */
function documents(onTestFinished: (fn: () => void) => void) {
  const main = new Y.Doc();
  main.get("t").insert(0, "Hello world");
  const suggestionDoc = new Y.Doc({ isSuggestionDoc: true });
  Y.applyUpdateV2(suggestionDoc, Y.encodeStateAsUpdateV2(main));
  const agentDoc = new Y.Doc({ isSuggestionDoc: true });
  Y.applyUpdateV2(agentDoc, Y.encodeStateAsUpdateV2(suggestionDoc));
  const attributions = Y.createContentMap();
  const renderer = Y.createDiffRenderer(main, suggestionDoc, { attributions });
  const providerOf = (doc: Y.Doc) =>
    new WebsocketProvider(
      "ws://yhub.test/api/ws/v1",
      "blocknote-document-agent/doc-1",
      doc,
      { connect: false, disableBc: true },
    );
  const suggestionProvider = providerOf(suggestionDoc);
  const agentProvider = providerOf(agentDoc);
  onTestFinished(() => {
    agentProvider.destroy();
    suggestionProvider.destroy();
    renderer.destroy();
    agentDoc.destroy();
    suggestionDoc.destroy();
    main.destroy();
  });
  return {
    main,
    suggestionDoc,
    attributions,
    renderer,
    suggestionProvider,
    agentDoc,
    agentProvider,
  };
}

/** The updates that `provider` sends to YHub from now: each update of `doc` whose origin is not the provider. */
function sentBy(doc: Y.Doc, provider: WebsocketProvider): Uint8Array[] {
  const sent: Uint8Array[] = [];
  doc.on("updateV2", (update: Uint8Array, origin: unknown) => {
    if (origin !== provider) {
      sent.push(update);
    }
  });
  return sent;
}

/**
 * The update of a tool call on the suggestion document, made by `change` on
 * a copy: the suggestion document does not change.
 */
function agentUpdate(
  suggestionDoc: Y.Doc,
  change: (text: Y.Node) => void,
): Uint8Array {
  const copy = new Y.Doc({ isSuggestionDoc: true });
  Y.applyUpdateV2(copy, Y.encodeStateAsUpdateV2(suggestionDoc));
  const updates: Uint8Array[] = [];
  copy.on("updateV2", (update: Uint8Array) => {
    updates.push(update);
  });
  copy.transact(() => change(copy.get("t")));
  copy.destroy();
  return updates[0];
}

/** "Hello" becomes "Hi", and "big " comes before "world". */
function shorter(text: Y.Node) {
  text.delete(0, 5);
  text.insert(0, "Hi");
  text.insert(3, "big ");
}

/**
 * Replaces `fetch` with a fake of YHub, which gives the attributions that it
 * recorded. `record` records a change of a connection of the agent of the
 * user `userId`, as YHub does.
 */
function fakeYhub(tab: ReturnType<typeof documents>) {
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
  function record(update: Uint8Array, userId: string) {
    const { inserts, deletes } = Y.createContentIdsFromUpdate(update);
    Y.insertIntoIdMap(
      recorded.inserts,
      Y.createIdMapFromIdSet(inserts, [
        Y.createContentAttribute("insert", userId),
        Y.createContentAttribute("insert:source", "ai"),
      ]),
    );
    Y.insertIntoIdMap(
      recorded.deletes,
      Y.createIdMapFromIdSet(deletes, [
        Y.createContentAttribute("delete", userId),
        Y.createContentAttribute("delete:source", "ai"),
      ]),
    );
  }
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = new URL(hrefOf(input));
    if (url.pathname === changesetPath) {
      return Response.json({
        attributions: Y.encodeContentMap(recorded).toBase64(),
      });
    }
    throw new Error(`The fake has no answer for ${url.href}`);
  });
  return { record };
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

describe("yhubAgentChanges", () => {
  it("shows the change in the tab at once, with the user of the tab as the author and the source of the agent", async ({
    onTestFinished,
  }) => {
    const tab = documents(onTestFinished);

    await yhubAgentChanges(options, tab).write(
      agentUpdate(tab.suggestionDoc, shorter),
    );

    // The deleted "Hello" stays visible as a deletion, and the copied
    // content of the tab is not a suggestion.
    const ofAgent = (kind: "insert" | "delete") => ({
      [kind]: ["user-1"],
      [`${kind}:source`]: "ai",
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
  });

  it("sends the change through the connection of the agent, not through the connection of the branch", async ({
    onTestFinished,
  }) => {
    const tab = documents(onTestFinished);
    const byAgent = sentBy(tab.agentDoc, tab.agentProvider);
    const byBranch = sentBy(tab.suggestionDoc, tab.suggestionProvider);
    const update = agentUpdate(tab.suggestionDoc, shorter);

    await yhubAgentChanges(options, tab).write(update);

    expect(byAgent).toHaveLength(1);
    expect(
      Y.equalIdSets(
        Y.createContentIdsFromUpdateV2(byAgent[0]).inserts,
        Y.createContentIdsFromUpdateV2(update).inserts,
      ),
    ).toBe(true);
    expect(byBranch).toEqual([]);
  });

  it("brings the replica of the agent up to the branch first: a change of the tab that the change of the agent needs is not sent by the connection of the agent", async ({
    onTestFinished,
  }) => {
    const tab = documents(onTestFinished);
    // A change of the tab: the connection of the branch sends it, and the
    // replica of the agent does not have it yet.
    tab.suggestionDoc.get("t").insert(11, "!");
    const byAgent = sentBy(tab.agentDoc, tab.agentProvider);
    // The change of the agent comes after the "!" of the tab.
    const update = agentUpdate(tab.suggestionDoc, (text) =>
      text.insert(12, " Yes."),
    );

    await yhubAgentChanges(options, tab).write(update);

    expect(tab.agentDoc.get("t").toString()).toBe("Hello world! Yes.");
    expect(byAgent).toHaveLength(1);
    expect(
      Y.equalIdSets(
        Y.createContentIdsFromUpdateV2(byAgent[0]).inserts,
        Y.createContentIdsFromUpdateV2(update).inserts,
      ),
    ).toBe(true);
  });
});

describe("followAttributions", () => {
  it("reads the attributions of a change that a different tab wrote: the change comes on the WebSocket without them", async ({
    onTestFinished,
  }) => {
    const tab = documents(onTestFinished);
    const { record } = fakeYhub(tab);
    const stop = followAttributions(options, tab);
    onTestFinished(stop);
    const update = agentUpdate(tab.suggestionDoc, shorter);

    // The run of a different tab: YHub records the change, and its
    // WebSocket gives the change to this tab. YHub has it as a V1 update.
    const fromYhub = Y.convertUpdateFormatV2ToV1(update);
    record(fromYhub, "user-2");
    Y.applyUpdate(tab.suggestionDoc, fromYhub, tab.suggestionProvider);

    await vi.waitFor(() => {
      expect(JSON.stringify(rendered(tab))).toContain('"insert":["user-2"]');
    });
  });

  it("does not read for a change that does not come on the WebSocket", async ({
    onTestFinished,
  }) => {
    const tab = documents(onTestFinished);
    fakeYhub(tab);
    const stop = followAttributions(options, tab);
    onTestFinished(stop);
    const reads = vi.mocked(globalThis.fetch);

    tab.main.get("t").insert(0, "A ");
    await new Promise((resolve) => setTimeout(resolve, 300));

    expect(reads).not.toHaveBeenCalled();
  });
});
