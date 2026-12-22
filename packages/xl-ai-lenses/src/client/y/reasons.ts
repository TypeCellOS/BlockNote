import type { BlockNoteEditor } from "@blocknote/core";
import { resolvedPositionsToRelativePositions } from "@y/prosemirror";
import * as Y from "@y/y";

// The reasons of the agent are data in the branch: a root type of the
// suggestion document, with one attribute for each tool call that changed
// it: its reason, and the content of its change (the inserted and the
// deleted items). The entry is in the same update as the change, thus each
// replica gets the reason together with the change, by each transport.
//
// REVIEW (with Nick): a decision to review. The reasons are data in the
// branch, not attributions of the store of the app (for example the
// `customAttributions` of YHub belong to a connection, not to one write).
// The entries are in the suggestion document only: the accept of one area
// does not take them into the main document, but "Accept all" of Yjs
// accepts each change of the suggestion document, also these entries. A
// reject keeps the entry of a rejected change: its content is gone, thus no
// area asks for its reason.

/**
 * The update of a write of the agent with its reason: `updateV2` (format
 * V2), and the entry of the tool call `toolCallId` in the reasons of the
 * branch, with the content of the write. A tool call without a reason gets
 * no entry.
 *
 * @internal
 */
export function withReason(
  updateV2: Uint8Array,
  toolCallId: string,
  reason: string,
): Uint8Array {
  if (reason === "") {
    return updateV2;
  }
  const { inserts, deletes } = Y.createContentIdsFromUpdateV2(updateV2);
  // The entry in a Y.Doc of its own, thus its update has only the entry. A
  // root type is the same type in each Y.Doc that has its name.
  const entryDoc = new Y.Doc();
  try {
    const entry: ReasonEntry = {
      reason,
      inserts: Y.encodeIdSet(inserts),
      deletes: Y.encodeIdSet(deletes),
    };
    entryDoc.get(REASONS).setAttr(toolCallId, entry);
    // `mergeUpdatesV2` takes updates on an `ArrayBuffer`: the copy of the
    // bytes gives one.
    return Y.mergeUpdatesV2([
      new Uint8Array(updateV2),
      Y.encodeStateAsUpdateV2(entryDoc),
    ]);
  } finally {
    entryDoc.destroy();
  }
}

/**
 * The reasons of the agent for the content of a range of the editor, each
 * one time, in the sequence of the document. The editor shows the
 * suggestion document, and `suggestionDoc` has the reasons.
 *
 * @internal
 */
export function reasonsInRange(
  editor: BlockNoteEditor<any, any, any>,
  suggestionDoc: Y.Doc,
  { from, to }: { from: number; to: number },
): string[] {
  const view = editor.prosemirrorView;
  if (view === undefined) {
    throw new Error("The editor of a review in the Yjs 14 mode has no view");
  }
  const reasonsOf = agentReasons(suggestionDoc);
  // The item of each character of the range: the reasons of two tool calls
  // can be in one text node of the editor.
  const positions = Array.from({ length: to - from }, (_value, index) =>
    view.state.doc.resolve(from + index),
  );
  const items = resolvedPositionsToRelativePositions(view, positions).map(
    (position) => position?.item ?? null,
  );
  return [
    ...new Set(items.flatMap((item) => (item === null ? [] : reasonsOf(item)))),
  ];
}

/**
 * The reasons of the agent in the suggestion document, for an item: the
 * reason of each tool call whose change inserted or deleted the item.
 *
 * @internal
 */
export function agentReasons(suggestionDoc: Y.Doc): (id: Y.ID) => string[] {
  const entries = Object.values(suggestionDoc.get(REASONS).getAttrs()).map(
    (value) => {
      const entry = entryOf(value);
      return {
        reason: entry.reason,
        inserts: Y.decodeIdSet(entry.inserts),
        deletes: Y.decodeIdSet(entry.deletes),
      };
    },
  );
  return (id) =>
    entries
      .filter(({ inserts, deletes }) => inserts.hasId(id) || deletes.hasId(id))
      .map(({ reason }) => reason);
}

/** The root type of the suggestion document with the reasons of the agent. */
const REASONS = "documentAgentReasons";

/** The reason of one tool call, as an attribute of the reasons of the branch. */
type ReasonEntry = {
  reason: string;
  /** The items that the change of the tool call inserted (`Y.encodeIdSet`). */
  inserts: Uint8Array;
  /** The items that the change of the tool call deleted (`Y.encodeIdSet`). */
  deletes: Uint8Array;
};

/** The entry of a tool call. Throws for a different value: only `withReason` writes the entries. */
function entryOf(value: unknown): ReasonEntry {
  if (
    typeof value === "object" &&
    value !== null &&
    "reason" in value &&
    typeof value.reason === "string" &&
    "inserts" in value &&
    value.inserts instanceof Uint8Array &&
    "deletes" in value &&
    value.deletes instanceof Uint8Array
  ) {
    return {
      reason: value.reason,
      inserts: value.inserts,
      deletes: value.deletes,
    };
  }
  throw new Error("An entry of the reasons of the branch has a wrong form");
}
