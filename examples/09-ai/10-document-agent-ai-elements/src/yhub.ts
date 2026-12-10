import { BlockNoteEditor, type PartialBlock } from "@blocknote/core";
import { blocksToYDoc } from "@blocknote/core/y";
import type { AgentChanges } from "@blocknote/xl-ai-lenses/y";
import { WebsocketProvider } from "@y/websocket";
import * as Y from "@y/y";

// The documents of the example in YHub (https://github.com/yjs/yhub): the
// main document, and a branch of it as the suggestion document of the
// agent. YHub keeps the attributions of each branch (the author and the
// extra attributes of each write), thus the author and the source of each
// change of the agent stay after a reload and show in each tab that loads
// the document.
//
// The example uses only the WebSocket and REST protocols of YHub. The
// changes of the agent go to YHub through a WebSocket connection of their
// own, with the custom attribution `source:ai` of YHub: YHub records the
// user of the tab as the author, with `source: ai` (see `yhubAgentChanges`).
// The reason of each change is data of the branch, in the same update.

/** The YHub organization of the example. The AI server writes only into it. */
const ORG = "blocknote-document-agent";

/** The branch of each document that is the suggestion document of the agent. */
const BRANCH = "agent-suggestions";

/**
 * The custom attributions of the connection of the agent: YHub records them
 * on each change of that connection, as `insert:source` and `delete:source`.
 */
const AGENT_ATTRIBUTIONS = { source: "ai" };

/** The name of the fragment of the editor in each Y.Doc. */
const FRAGMENT = "blocknote";

/** How long the page waits for the first sync with YHub. */
const SYNC_TIMEOUT = 10_000;

/**
 * How long the page waits after a change of the branch from YHub before it
 * reads the attributions: the changes of a run of the agent come one after
 * the other, and one read gets the attributions of all of them.
 */
const FOLLOW_DELAY = 100;

/** The documents of one document of the example, open in this tab. */
export type YhubDocuments = {
  /** The fragment of the main document. */
  fragment: Y.Node;
  suggestionDoc: Y.Doc;
  /** The renderer of the main document and the suggestion document. */
  renderer: Y.DiffRenderer;
  /** The provider of the main document: the cursors of the users. */
  provider: WebsocketProvider;
  agentChanges: AgentChanges;
  /** Closes the connections, and frees the documents. */
  destroy: () => void;
};

/** Where the documents are, and who opens them. */
export type YhubOptions = {
  /** The YHub API, for example `http://localhost:4453/api`. */
  yhubUrl: string;
  /** The ID of the document in the organization of the example. */
  documentId: string;
  /** The YHub user of this tab: the author of its writes. */
  userId: string;
  /** The content of a new document. */
  initialContent: PartialBlock[];
};

/**
 * Opens the main document and its suggestion document from YHub, with the
 * attributions of the suggestion document, and the connection of the agent
 * to the suggestion document. A new document gets `initialContent`. Gives
 * an error if YHub does not answer.
 */
export async function openYhubDocuments(
  options: YhubOptions,
): Promise<
  { error?: undefined; documents: YhubDocuments } | { error: "no-yhub" }
> {
  const { yhubUrl, documentId, userId } = options;
  const socketUrl = `${yhubUrl.replace(/^http/, "ws")}/ws/v1`;
  const room = `${ORG}/${documentId}`;
  const main = new Y.Doc();
  const suggestionDoc = new Y.Doc({ isSuggestionDoc: true });
  // `disableBc`: the BroadcastChannel of the provider has only the room in
  // its name, not the branch. With it, the main document and the branch
  // would exchange their updates in the browser.
  const provider = new WebsocketProvider(socketUrl, room, main, {
    params: { userid: userId },
    disableBc: true,
  });
  const suggestionProvider = new WebsocketProvider(
    socketUrl,
    room,
    suggestionDoc,
    { params: { userid: userId, branch: BRANCH }, disableBc: true },
  );
  // The connection of the agent: a replica of the branch of its own, thus it
  // sends only the changes of the agent, each one with the custom
  // attributions of the agent.
  const agentDoc = new Y.Doc({ isSuggestionDoc: true });
  const agentProvider = new WebsocketProvider(socketUrl, room, agentDoc, {
    params: {
      userid: userId,
      branch: BRANCH,
      customAttributions: Object.entries(AGENT_ATTRIBUTIONS)
        .map(([key, value]) => `${key}:${value}`)
        .join(","),
    },
    disableBc: true,
  });
  function close() {
    provider.destroy();
    suggestionProvider.destroy();
    agentProvider.destroy();
    main.destroy();
    suggestionDoc.destroy();
    agentDoc.destroy();
  }

  const synced = await Promise.all([
    syncOf(provider),
    syncOf(suggestionProvider),
    syncOf(agentProvider),
  ]);
  const attributions = synced.every(Boolean)
    ? await readAttributions(options)
    : undefined;
  if (attributions === undefined) {
    close();
    return { error: "no-yhub" };
  }

  if (main.get(FRAGMENT).length === 0) {
    const seed = BlockNoteEditor.create();
    Y.applyUpdateV2(
      main,
      Y.encodeStateAsUpdateV2(
        blocksToYDoc(seed, options.initialContent, FRAGMENT),
      ),
    );
  }
  // A YHub branch starts empty, and YHub has no fork: the page copies the
  // main document into the branch. It also copies the changes of the main
  // document that came while no page had the branch open. Later changes of
  // the main document come into the branch through the renderer. YHub
  // records this user as the author of the copied content in the branch;
  // the renderer does not show it as a suggestion.
  Y.applyUpdateV2(suggestionDoc, Y.encodeStateAsUpdateV2(main));

  const renderer = Y.createDiffRenderer(main, suggestionDoc, {
    attributions,
  });
  const agentDocuments = {
    suggestionDoc,
    suggestionProvider,
    attributions,
    renderer,
  };
  // AGENT-REVIEW (low): The follow starts after the first read: a change that
  // comes on the WebSocket during that read gets no follow read. Repair: start
  // to follow before the first read.
  const stopFollowing = followAttributions(options, agentDocuments);
  return {
    documents: {
      fragment: main.get(FRAGMENT),
      suggestionDoc,
      renderer,
      provider,
      agentChanges: yhubAgentChanges(options, {
        ...agentDocuments,
        agentDoc,
        agentProvider,
      }),
      destroy() {
        stopFollowing();
        renderer.destroy();
        close();
      },
    },
  };
}

/** The documents of a tab that the changes of the agent use. */
type AgentDocuments = {
  suggestionDoc: Y.Doc;
  /** The provider of the suggestion document: the origin of its updates. */
  suggestionProvider: WebsocketProvider;
  /** The attributions of the suggestion document in this tab. */
  attributions: Y.ContentMap;
  /** The renderer of the main document and the suggestion document. */
  renderer: Y.DiffRenderer;
};

/**
 * The changes of the agent in YHub. The change of a tool call goes into the
 * branch through the connection of the agent (`agentDoc`, `agentProvider`):
 * YHub records the user of this tab as the author, with the custom
 * attributions of the agent. The tab knows what YHub records, thus it puts
 * the same attributions into its own attributions before the change comes
 * in, and it reads nothing from YHub. The other tabs read them with
 * `followAttributions`.
 */
export function yhubAgentChanges(
  options: Pick<YhubOptions, "userId">,
  documents: AgentDocuments & {
    /** The replica of the branch of the connection of the agent. */
    agentDoc: Y.Doc;
    agentProvider: WebsocketProvider;
  },
): AgentChanges {
  const { suggestionDoc, suggestionProvider, attributions } = documents;
  const { agentDoc, agentProvider } = documents;
  return {
    async write(updateV2) {
      const { inserts, deletes } = Y.createContentIdsFromUpdateV2(updateV2);
      const custom = Object.entries(AGENT_ATTRIBUTIONS);
      Y.insertIntoIdMap(
        attributions.inserts,
        Y.createIdMapFromIdSet(inserts, [
          Y.createContentAttribute("insert", options.userId),
          ...custom.map(([key, value]) =>
            Y.createContentAttribute(`insert:${key}`, value),
          ),
        ]),
      );
      Y.insertIntoIdMap(
        attributions.deletes,
        Y.createIdMapFromIdSet(deletes, [
          Y.createContentAttribute("delete", options.userId),
          ...custom.map(([key, value]) =>
            Y.createContentAttribute(`delete:${key}`, value),
          ),
        ]),
      );
      // The replica of the agent must have each item that the change needs:
      // else Yjs keeps the change waiting, and a later sync applies it with
      // the provider as the origin, thus the provider never sends it. The
      // changes of this tab that the replica does not have yet get the
      // provider as the origin: the connection of the branch sends them.
      Y.applyUpdateV2(
        agentDoc,
        Y.encodeStateAsUpdateV2(suggestionDoc, Y.encodeStateVector(agentDoc)),
        agentProvider,
      );
      // With no origin: the connection of the agent sends the change.
      Y.applyUpdateV2(agentDoc, updateV2);
      // The tab shows the change at once. With its provider as the origin,
      // the connection of the branch does not send it again.
      Y.applyUpdateV2(suggestionDoc, updateV2, suggestionProvider);
    },
  };
}

/**
 * Reads the attributions from YHub after a change of the branch came on the
 * WebSocket: YHub does not send attributions on the WebSocket, thus the
 * changes of a different tab (for example a run of the agent, or a
 * decision) come without them. Gives the function that ends it.
 *
 * FUTURE: the copies of the main document into the branch also come on
 * the WebSocket, thus typing in a different tab gives about ten reads in a
 * second (measured). A read only for changes that the main document does
 * not have would avoid them.
 */
export function followAttributions(
  options: Pick<YhubOptions, "yhubUrl" | "documentId" | "userId">,
  documents: AgentDocuments,
): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let ended = false;
  async function read() {
    timer = undefined;
    const recorded = await readAttributions(options);
    // AGENT-REVIEW (medium): After the last tool call of a run, no next change
    // comes. One REST failure then leaves that area with no author until a
    // reload. Repair: try the read again a few times, with a delay.
    // If YHub does not answer, the next change of the branch reads again.
    if (!ended && recorded !== undefined) {
      addRecordedAttributions(documents, recorded);
    }
  }
  // The provider gives each change from YHub with itself as the origin.
  function onUpdate(_update: Uint8Array, origin: unknown) {
    if (origin === documents.suggestionProvider && timer === undefined) {
      timer = setTimeout(() => void read(), FOLLOW_DELAY);
    }
  }
  documents.suggestionDoc.on("update", onUpdate);
  return () => {
    ended = true;
    clearTimeout(timer);
    documents.suggestionDoc.off("update", onUpdate);
  };
}

/**
 * Adds the attributions that YHub recorded and that this tab does not have
 * yet: to the attributions of the tab (for the renderer when a change comes
 * in later), and to the renderer for the
 * changes that it shows already. The renderer reads the attributions of a
 * change only when the change comes in, and the WebSocket can bring a
 * change before its attributions.
 */
function addRecordedAttributions(
  { attributions, renderer }: AgentDocuments,
  recorded: Y.ContentMap,
): void {
  const inserts = Y.diffIdMap(
    recorded.inserts,
    Y.createIdSetFromIdMap(attributions.inserts),
  );
  const deletes = Y.diffIdMap(
    recorded.deletes,
    Y.createIdSetFromIdMap(attributions.deletes),
  );
  Y.insertIntoIdMap(attributions.inserts, inserts);
  Y.insertIntoIdMap(attributions.deletes, deletes);

  // Each kind only for the content that the renderer shows as that kind:
  // the branch also has inserts of copied content of the main document
  // (with the user who copied them as the author), and the renderer does
  // not show a deleted item that has an insert attribution.
  const shownInserts = Y.intersectMaps(
    inserts,
    Y.createIdSetFromIdMap(renderer.inserts),
  );
  const shownDeletes = Y.intersectMaps(
    deletes,
    Y.createIdSetFromIdMap(renderer.deletes),
  );
  const shown = Y.mergeIdSets([
    Y.createIdSetFromIdMap(shownInserts),
    Y.createIdSetFromIdMap(shownDeletes),
  ]);
  if (shown.isEmpty()) {
    return;
  }
  // FUTURE: the renderer of Yjs has no function to add attributions. Its
  // own code replaces these two maps in the same way, and the editor
  // renders the content of a `change` event again.
  renderer.inserts = Y.mergeIdMaps([renderer.inserts, shownInserts]);
  renderer.deletes = Y.mergeIdMaps([renderer.deletes, shownDeletes]);
  // AGENT-REVIEW (medium, design): The marks get the late authors only because
  // this code writes internal fields of the renderer (`inserts`, `deletes`)
  // and emits `change` itself, on `@y/y` 14.0.0-rc.26. Mark this code as tied
  // to that version of Yjs.
  renderer.emit("change", [shown, addRecordedAttributions, false]);
}

/**
 * The attributions of the suggestion document in YHub, or `undefined` if
 * YHub does not answer.
 */
async function readAttributions({
  yhubUrl,
  documentId,
  userId,
}: Pick<YhubOptions, "yhubUrl" | "documentId" | "userId">): Promise<
  Y.ContentMap | undefined
> {
  const url = new URL(`${yhubUrl}/changeset/v1/${ORG}/${documentId}`);
  url.searchParams.set("branch", BRANCH);
  url.searchParams.set("attributions", "true");
  url.searchParams.set("userid", userId);
  // YHub keeps each answer for some seconds for the same query, and `to`
  // is a part of the query. A `to` after each change, with a random part,
  // gives a new query for each read and does not depend on the clocks.
  url.searchParams.set(
    "to",
    String(Number.MAX_SAFE_INTEGER - Math.floor(Math.random() * 2 ** 32)),
  );
  let response: Response;
  try {
    response = await fetch(url, { headers: { accept: "application/json" } });
  } catch (error) {
    // `fetch` rejects with a `TypeError` when the server does not answer.
    if (error instanceof TypeError) {
      return undefined;
    }
    throw error;
  }
  if (!response.ok) {
    return undefined;
  }
  // YHub gives a byte field of a JSON answer in base64.
  const body: unknown = await response.json();
  if (
    typeof body !== "object" ||
    body === null ||
    !("attributions" in body) ||
    typeof body.attributions !== "string"
  ) {
    throw new Error("The changeset of YHub has no attributions");
  }
  return Y.decodeContentMap(Uint8Array.fromBase64(body.attributions));
}

/** True when the provider has its first sync, false after `SYNC_TIMEOUT`. */
function syncOf(provider: WebsocketProvider): Promise<boolean> {
  return new Promise((resolve) => {
    if (provider.synced) {
      resolve(true);
      return;
    }
    const timer = setTimeout(() => {
      provider.off("sync", onSync);
      resolve(false);
    }, SYNC_TIMEOUT);
    function onSync(synced: boolean) {
      if (synced) {
        clearTimeout(timer);
        provider.off("sync", onSync);
        resolve(true);
      }
    }
    provider.on("sync", onSync);
  });
}
