import { BlockNoteEditor } from "@blocknote/core";
import { yfragmentToBlocks } from "@blocknote/core/y";
import { applyOperations } from "@blocknote/xl-ai/text-lens";
import { applyYDocOperations } from "@blocknote/xl-ai/text-lens/y";
import type * as Y from "@y/y";

import type { ToolTarget } from "../../tools/index.js";

/**
 * The origin of the transaction of one tool call of the agent in the
 * suggestion document, with the reason of the tool call. See
 * `recordAgentChanges`.
 *
 * @internal
 */
export class AgentChange {
  readonly reason: string;

  constructor(reason: string) {
    this.reason = reason;
  }
}

/**
 * The suggestion document as the target of the tool calls of a run: the
 * change of each tool call goes into the suggestion document, as one
 * transaction with the origin `AgentChange`.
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
): ToolTarget {
  const doc = fragment.doc;
  if (doc === null) {
    throw new Error("The fragment of the suggestion document has no Y.Doc");
  }
  return {
    // A step has no pause. Thus, the steps run one at a time.
    async step(run) {
      const working = BlockNoteEditor.create({
        schema: editor.schema,
        initialContent: yfragmentToBlocks(editor, fragment),
      });
      const result = run(working);
      if (result.change === undefined) {
        return result.output;
      }
      const { operations, reason } = result.change;
      doc.transact(() => {
        applyYDocOperations(editor, fragment, operations);
      }, new AgentChange(reason));
      working.transact((tr) => applyOperations(tr, operations));
      return result.output(working);
    },
  };
}
