import type { BlockNoteEditor } from "@blocknote/core";
import { resolvedPositionsToRelativePositions } from "@y/prosemirror";

import type { AgentChanges } from "./agentChanges.js";

/**
 * The reasons of the agent for the content of a range of the editor, each
 * one time, in the sequence of the document. The editor shows the
 * suggestion document.
 *
 * @internal
 */
export function reasonsInRange(
  editor: BlockNoteEditor<any, any, any>,
  agentChanges: AgentChanges,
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
        item === null ? [] : agentChanges.reasonsOf(item),
      ),
    ),
  ];
}
