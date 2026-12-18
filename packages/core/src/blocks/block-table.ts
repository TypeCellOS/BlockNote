import { Node } from "@tiptap/core";
import { createExtension } from "../editor/BlockNoteExtension.js";
import { BLOCK_GROUP_CHILD_GROUP } from "../schema/blocks/children.js";
import { createBlockSpecFromTiptapNode } from "../schema/index.js";
import tableExtensions, { TableNode, tablePropSchema } from "./Table/block.js";
export {
  migrateTablesToBlockTables,
  migrateProseMirrorTablesToBlockTables,
} from "./Table/migrateTables.js";

const TiptapBlockTable = TableNode.extend({
  name: "blockTable",
});

const BlockTableCellContent = Node.create({
  name: "blockTableCellContent",
  content: `${BLOCK_GROUP_CHILD_GROUP}+`,
  isolating: true,
  renderHTML() {
    return ["div", 0];
  },
});

/**
 * Tables containing blocks in their cells. Empty cells require an inline `paragraph`.
 * Omit the `except` call to keep simple tables alongside block tables.
 *
 * @example
 * import { BlockNoteSchema } from "@blocknote/core";
 * import { blockTable } from "@blocknote/core/blocks/block-table";
 * const schema = BlockNoteSchema.create()
 *   .except({ blockSpecs: ["table"] })
 *   .extend({ blockSpecs: { blockTable } });
 */
export const blockTable = createBlockSpecFromTiptapNode(
  {
    node: TiptapBlockTable,
    type: "blockTable",
    content: "table",
  },
  tablePropSchema,
  [
    tableExtensions(),
    createExtension({
      key: "block-table-cell-content",
      tiptapExtensions: [BlockTableCellContent],
    }),
  ],
);
