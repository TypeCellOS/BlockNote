import * as Y from "@y/y";

/**
 * The changes of the agent in the suggestion document: how the change of a
 * tool call gets into the suggestion document, with the agent as its
 * source. The place where the app keeps its documents and their
 * attributions decides it. For an app that keeps the attributions itself,
 * see `localAgentChanges`.
 */
export type AgentChanges = {
  /**
   * Writes the change of one tool call into the suggestion document of the
   * editor, as a change of the agent. `updateV2` is a Yjs update (format V2)
   * on the state of that suggestion document. It also has the reason of the
   * tool call, as data of the branch (see `reasons.ts`). The promise ends
   * when the suggestion document has the change and the attributions of the
   * renderer have its author: the renderer reads the attributions of a
   * change when the change comes in.
   */
  write(updateV2: Uint8Array): Promise<void>;
};

/**
 * The changes of the agent for an app that keeps the attributions of the
 * suggestion document itself: each change goes into the suggestion document
 * of the editor, and its author `agentUserId` goes into `attributions`. Give the same attributions to the renderer of the
 * suggestion document. The provider of the app syncs the suggestion
 * document, and the app saves and syncs the attributions.
 */
export function localAgentChanges(
  suggestionDoc: Y.Doc,
  attributions: Y.ContentMap,
  agentUserId: string,
): AgentChanges {
  return {
    async write(updateV2) {
      const { inserts, deletes } = Y.createContentIdsFromUpdateV2(updateV2);
      // Before the update: the renderer reads the attributions of a change
      // when the change comes in.
      Y.insertIntoIdMap(
        attributions.inserts,
        Y.createIdMapFromIdSet(inserts, [
          Y.createContentAttribute("insert", agentUserId),
        ]),
      );
      Y.insertIntoIdMap(
        attributions.deletes,
        Y.createIdMapFromIdSet(deletes, [
          Y.createContentAttribute("delete", agentUserId),
        ]),
      );
      Y.applyUpdateV2(suggestionDoc, updateV2);
    },
  };
}
