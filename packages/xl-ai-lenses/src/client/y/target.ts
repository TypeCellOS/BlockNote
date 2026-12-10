import { BlockNoteEditor } from "@blocknote/core";
import { findTypeInOtherYdoc, yfragmentToBlocks } from "@blocknote/core/y";
import {
  applyOperations,
  type BlockOperation,
} from "@blocknote/xl-ai/text-lens";
import { applyYDocOperations } from "@blocknote/xl-ai/text-lens/y";
import * as Y from "@y/y";

import type { ToolResult, ToolTarget } from "../../tools/index.js";
import type { AgentChanges } from "./agentChanges.js";

/**
 * The suggestion document as the target of the tool calls of a run: the
 * change of each tool call goes into the suggestion document through
 * `agentChanges`, with the reason of the tool call. The target does not
 * write into the suggestion document itself: `agentChanges` decides how the
 * change gets its author.
 *
 * The tools work on a document of their own, with the content of the
 * suggestion document: the editor also shows the text that the agent
 * deleted, and the agent must not read that text.
 *
 * @internal
 */
export function createSuggestionTarget(
  editor: BlockNoteEditor<any, any, any>,
  fragment: Y.Node,
  agentChanges: AgentChanges,
): ToolTarget {
  async function runStep<Output>(
    run: (editor: BlockNoteEditor<any, any, any>) => ToolResult<Output>,
  ): Promise<Output> {
    const working = BlockNoteEditor.create({
      schema: editor.schema,
      initialContent: yfragmentToBlocks(editor, fragment),
    });
    const result = run(working);
    if (result.change === undefined) {
      return result.output;
    }
    const { operations, reason } = result.change;
    await agentChanges.write({
      updateV2: updateOf(editor, fragment, operations),
      reason,
    });
    working.transact((tr) => applyOperations(tr, operations));
    return result.output(working);
  }

  // A write can wait (for example for a server), and each step reads the
  // document that the step before it wrote. Thus, a step starts when the
  // step before it ends. The error of a failed step goes to the caller of
  // that step, and the next step runs.
  let previous = Promise.resolve();
  return {
    async step(run) {
      const before = previous;
      const { promise, resolve } = Promise.withResolvers<void>();
      previous = promise;
      try {
        await before;
        return await runStep(run);
      } finally {
        resolve();
      }
    },
  };
}

// AGENT-REVIEW (low): The design note says "the lens writes without a copy",
// but this function copies the full suggestion Y.Doc for each tool call to get
// the update. Not a finding of speed (no measurement): correct the claim.
/**
 * The change of `operations` as a Yjs update (format V2) on the state of
 * the document of `fragment`, with only the changes of this write: the
 * changes of the agent get their author and their reason from the content
 * of this update. A copy of the document makes the change: the document
 * itself does not change.
 */
function updateOf(
  editor: BlockNoteEditor<any, any, any>,
  fragment: Y.Node,
  operations: BlockOperation[],
): Uint8Array {
  const doc = fragment.doc;
  if (doc === null) {
    throw new Error("The fragment of the suggestion document has no Y.Doc");
  }
  const copy = new Y.Doc({ isSuggestionDoc: doc.isSuggestionDoc, gc: doc.gc });
  try {
    Y.applyUpdateV2(copy, Y.encodeStateAsUpdateV2(doc));
    const before = Y.snapshot(copy);
    applyYDocOperations(
      editor,
      findTypeInOtherYdoc(fragment, copy),
      operations,
    );
    // FUTURE: the return value of `applyYDocOperations`, when the lens gives
    // only the changes of the write (2.40 of the follow-ups of the lens). Its
    // update now has the whole delete set of the Y.Doc: a state vector holds
    // no deletions. Thus the update keeps only the new deletions.
    const sinceBefore = Y.encodeStateAsUpdateV2(
      copy,
      Y.encodeStateVector(before.sv),
    );
    return Y.intersectUpdateWithContentIdsV2(sinceBefore, {
      inserts: Y.createContentIdsFromUpdateV2(sinceBefore).inserts,
      deletes: Y.diffIdSet(
        Y.createDeleteSetFromStructStore(copy.store),
        before.ds,
      ),
    });
  } finally {
    copy.destroy();
  }
}
