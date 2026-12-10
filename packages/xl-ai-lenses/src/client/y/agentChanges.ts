import * as Y from "@y/y";

/**
 * The changes of the agent in the suggestion document: how the change of a
 * tool call gets into the suggestion document, with the agent as its author
 * and with the reason of the tool call, and how the review reads the reason
 * again. The place where the app keeps its documents and their attributions
 * decides both. For an app that keeps the attributions itself, see
 * `localAgentChanges`.
 */
export type AgentChanges = {
  /**
   * Writes the change of one tool call into the suggestion document of the
   * editor, as a change of the agent with the reason of the tool call.
   * `updateV2` is a Yjs update (format V2) on the state of that suggestion
   * document. The promise ends when the suggestion document has the change
   * and the attributions of the renderer have its author: the renderer
   * reads the attributions of a change when the change comes in.
   */
  write(change: { updateV2: Uint8Array; reason: string }): Promise<void>;
  /**
   * The reasons of the agent for the insert and for the delete of the item
   * `id` of the suggestion document.
   */
  reasonsOf(id: Y.ID): string[];
};

// REVIEW: a decision to check. The reason of a tool call is an attribute of
// its changes in the attributions of the suggestion document, next to the
// user of the agent. Thus an app that saves and syncs the attributions (it
// must, to show the author of a suggestion after a reload and in the other
// tabs) also saves and syncs the reasons. Yjs keeps an attribute whose name
// starts with "_" in the attributions, but not in the marks of the editor.

/** The attribute of the reason of the agent for a change. */
const reasonAttribute = "_documentAgentReason";

/**
 * The changes of the agent for an app that keeps the attributions of the
 * suggestion document itself: each change goes into the suggestion document
 * of the editor, and its author `agentUserId` and its reason go into
 * `attributions`. Give the same attributions to the renderer of the
 * suggestion document. The provider of the app syncs the suggestion
 * document, and the app saves and syncs the attributions.
 */
export function localAgentChanges(
  suggestionDoc: Y.Doc,
  attributions: Y.ContentMap,
  agentUserId: string,
): AgentChanges {
  return {
    async write({ updateV2, reason }) {
      const reasons =
        reason === ""
          ? []
          : [Y.createContentAttribute(reasonAttribute, reason)];
      const { inserts, deletes } = Y.createContentIdsFromUpdateV2(updateV2);
      // Before the update: the renderer reads the attributions of a change
      // when the change comes in.
      Y.insertIntoIdMap(
        attributions.inserts,
        Y.createIdMapFromIdSet(inserts, [
          Y.createContentAttribute("insert", agentUserId),
          ...reasons,
        ]),
      );
      Y.insertIntoIdMap(
        attributions.deletes,
        Y.createIdMapFromIdSet(deletes, [
          Y.createContentAttribute("delete", agentUserId),
          ...reasons,
        ]),
      );
      Y.applyUpdateV2(suggestionDoc, updateV2);
    },
    reasonsOf(id) {
      return [attributions.inserts, attributions.deletes].flatMap((map) =>
        map
          .sliceId(id, 1)
          .flatMap(({ attrs }) => attrs ?? [])
          .filter((attribute) => attribute.name === reasonAttribute)
          .map((attribute) => String(attribute.val)),
      );
    },
  };
}
