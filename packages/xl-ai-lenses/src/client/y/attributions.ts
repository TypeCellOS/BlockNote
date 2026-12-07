import type { BlockNoteEditor } from "@blocknote/core";
import { resolvedPositionsToRelativePositions } from "@y/prosemirror";
import * as Y from "@y/y";

import { AgentChange } from "./target.js";

// REVIEW: a decision to check. The reason of a tool call is an attribute of
// its changes in the attributions of the suggestion document, next to the
// user of the agent. Thus an app that saves and syncs the attributions (it
// must, to show the author of a suggestion after a reload and in the other
// tabs) also saves and syncs the reasons. Yjs keeps an attribute whose name
// starts with "_" in the attributions, but not in the marks of the editor.

/** The attribute of the reason of the agent for a change. */
const reasonAttribute = "_documentAgentReason";

/**
 * Records each change of the document agent in the suggestion document in
 * the attributions: as a change of the agent user `agentUserId`, with the
 * reason of its tool call. Give the same attributions to the renderer of
 * the suggestion document and to the extension (`YjsOptions`).
 *
 * Call it before the app makes the renderer: the renderer reads the
 * attributions of a change when the change comes in.
 */
export function recordAgentChanges(
  suggestionDoc: Y.Doc,
  attributions: Y.ContentMap,
  agentUserId: string,
): void {
  suggestionDoc.on("beforeObserverCalls", (tr) => {
    if (!(tr.origin instanceof AgentChange)) {
      return;
    }
    const reason =
      tr.origin.reason === ""
        ? []
        : [Y.createContentAttribute(reasonAttribute, tr.origin.reason)];
    if (!tr.insertSet.isEmpty()) {
      Y.insertIntoIdMap(
        attributions.inserts,
        Y.createIdMapFromIdSet(tr.insertSet, [
          Y.createContentAttribute("insert", agentUserId),
          ...reason,
        ]),
      );
    }
    if (!tr.deleteSet.isEmpty()) {
      Y.insertIntoIdMap(
        attributions.deletes,
        Y.createIdMapFromIdSet(tr.deleteSet, [
          Y.createContentAttribute("delete", agentUserId),
          ...reason,
        ]),
      );
    }
  });
}

/**
 * The reasons of the agent for the content of a range of the editor, each
 * one time, in the sequence of the document. The editor shows the
 * suggestion document.
 *
 * @internal
 */
export function reasonsInRange(
  editor: BlockNoteEditor<any, any, any>,
  attributions: Y.ContentMap,
  { from, to }: { from: number; to: number },
): string[] {
  const view = editor.prosemirrorView;
  if (view === undefined) {
    throw new Error("The editor of a review in the Yjs 14 mode has no view");
  }
  // The item of each character of the range: the reasons of two tool calls
  // can be in one text node of the editor.
  const positions = Array.from({ length: to - from }, (_value, index) =>
    view.state.doc.resolve(from + index),
  );
  const items = resolvedPositionsToRelativePositions(view, positions).map(
    (position) => position?.item ?? null,
  );
  return [
    ...new Set(
      items.flatMap((item) =>
        item === null ? [] : reasonsOfItem(attributions, item),
      ),
    ),
  ];
}

/** The reasons of the agent for the insert and the delete of one item. */
function reasonsOfItem(attributions: Y.ContentMap, item: Y.ID): string[] {
  return [attributions.inserts, attributions.deletes].flatMap((map) =>
    map
      .sliceId(item, 1)
      .flatMap(({ attrs }) => attrs ?? [])
      .filter((attribute) => attribute.name === reasonAttribute)
      .map((attribute) => String(attribute.val)),
  );
}
