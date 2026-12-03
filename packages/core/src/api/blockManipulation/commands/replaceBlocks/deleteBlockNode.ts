import type { ResolvedPos } from "prosemirror-model";
import type { Transaction } from "prosemirror-state";
import { blockToNode } from "../../../nodeConversions/blockToNode.js";

/** Delete a block node, keeping a surviving cell's block list nonempty. */
export function deleteBlockNode(tr: Transaction, $pos: ResolvedPos) {
  const end = $pos.pos + $pos.nodeAfter!.nodeSize;
  if (
    $pos.parent.type.name === "blockTableCellContent" &&
    $pos.parent.childCount === 1
  ) {
    // Replace the block directly so ProseMirror doesn't fit an ID-less filler.
    const paragraph = blockToNode({ type: "paragraph" }, tr.doc.type.schema);
    tr.replaceWith($pos.pos, end, paragraph);
  } else {
    tr.delete($pos.pos, end);
  }
}
