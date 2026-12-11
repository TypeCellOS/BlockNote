import { Fragment } from "prosemirror-model";
import { Plugin } from "prosemirror-state";
import { findTable } from "prosemirror-tables";
import type { Transform } from "prosemirror-transform";
import { blockToNode } from "../../api/nodeConversions/blockToNode.js";

/** Convert simple cell bodies inserted by shared table operations in a block table. */
export function repairBlockTableCellBodies(
  tr: Transform,
  from = 0,
  to = tr.doc.content.size,
) {
  const { doc } = tr;
  const { schema } = doc.type;
  const { tableParagraph, blockTableCellContent, paragraph } = schema.nodes;
  if (!tableParagraph || !blockTableCellContent) {
    return tr;
  }
  let offset = 0;
  doc.nodesBetween(from, to, (node, pos) => {
    const role = node.type.spec.tableRole;
    if (
      (role !== "cell" && role !== "header_cell") ||
      !node.childCount ||
      !node.children.every((paragraph) => paragraph.type === tableParagraph) ||
      findTable(doc.resolve(pos))?.node.type.name !== "blockTable"
    ) {
      return;
    }

    const body = blockTableCellContent.createChecked(
      undefined,
      node.children.map((simple) => {
        const block = blockToNode({ type: "paragraph" }, schema);
        return block.copy(
          Fragment.from(paragraph.createChecked(undefined, simple.content)),
        );
      }),
    );
    // The scan uses the original document's positions.
    const start = pos + 1 + offset;
    tr.replaceWith(start, start + node.content.size, body);
    offset += body.nodeSize - node.content.size;
    return false;
  });
  return tr;
}

export const repairBlockTableCellBodiesPlugin = new Plugin({
  appendTransaction(transactions, oldState, { doc, tr }) {
    if (!transactions.some(({ docChanged }) => docChanged)) {
      return;
    }
    const from = oldState.doc.content.findDiffStart(doc.content);
    if (from === null) {
      return;
    }
    const end = oldState.doc.content.findDiffEnd(doc.content)!;
    // The common prefix and suffix can overlap when cells are identical.
    const overlap = Math.max(0, from - Math.min(end.a, end.b));
    repairBlockTableCellBodies(tr, from, end.b + overlap);
    return tr.docChanged ? tr : undefined;
  },
});
