import { DOMSerializer, Fragment, Node, Schema } from "prosemirror-model";
import {
  BlockSchema,
  InlineContentSchema,
  PartialBlockTableContent,
  StyleSchema,
} from "../../../../schema/index.js";
import { tableContentToNodes } from "../../../nodeConversions/blockToNode.js";
import { nodeToBlock } from "../../../nodeConversions/nodeToBlock.js";

/** Reuse the native row/cell specs, and render each cell's blocks normally. */
export function serializeBlockTableRows<
  B extends BlockSchema,
  I extends InlineContentSchema,
  S extends StyleSchema,
>(
  content: PartialBlockTableContent<B, I, S>,
  schema: Schema,
  serializer: DOMSerializer,
  doc: Document,
  renderBlocks: (
    blocks: ReturnType<typeof nodeToBlock<B, I, S>>[],
  ) => DocumentFragment,
) {
  const rows = tableContentToNodes(content, schema);
  function renderCell(cell: Node) {
    const { dom, contentDOM } = DOMSerializer.renderSpec(
      doc,
      serializer.nodes[cell.type.name](cell),
    );
    const blocks = cell.children.flatMap((body) =>
      body.children.map((block) => nodeToBlock<B, I, S>(block, body)),
    );
    contentDOM!.appendChild(renderBlocks(blocks));
    return { dom };
  }

  const cellSerializer = new DOMSerializer(
    {
      ...serializer.nodes,
      tableCell: renderCell,
      tableHeader: renderCell,
    },
    serializer.marks,
  );
  const body = doc.createElement("tbody");
  cellSerializer.serializeFragment(
    Fragment.fromArray(rows),
    { document: doc },
    body,
  );
  return body;
}
