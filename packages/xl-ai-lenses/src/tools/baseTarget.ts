import type { BlockNoteEditor } from "@blocknote/core";
import { applyOperations } from "@blocknote/xl-ai/text-lens";

import type { ToolTarget } from "./tool.js";

/**
 * The base as the target of the tool calls of a run: the change of a tool
 * call goes into the document of the editor at once, without a review. It
 * is one transaction, thus one undo of the editor reverts it.
 */
export function createBaseTarget(
  editor: BlockNoteEditor<any, any, any>,
): ToolTarget {
  return {
    // A step has no pause. Thus, the steps run one at a time.
    async step(run) {
      const result = run(editor);
      if (result.change === undefined) {
        return result.output;
      }
      const { operations } = result.change;
      editor.transact((tr) => {
        // The steps come from operations, not from a user who types: the
        // autolink plugin of the editor must not change a URL of the text
        // into a link.
        tr.setMeta("preventAutolink", true);
        applyOperations(tr, operations);
      });
      return result.output(editor);
    },
  };
}
