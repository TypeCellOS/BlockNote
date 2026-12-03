import { Node } from "@tiptap/core";
import { createExtension } from "../editor/BlockNoteExtension.js";
import { suggestionMarks } from "../pm-nodes/suggestionMarks.js";
import { BLOCK_GROUP_CHILD_GROUP } from "../schema/blocks/children.js";
import {
  type BlockSpecs,
  createBlockSpecFromTiptapNode,
  type InlineContentSpecs,
  type StyleSpecs,
} from "../schema/index.js";
import { BlockNoteSchema } from "./BlockNoteSchema.js";
import { defaultBlockSpecs } from "./defaultBlocks.js";
import tableExtensions, { tablePropSchema } from "./Table/block.js";

const TiptapBlockTable = Node.create({
  name: "blockTable",
  content: "tableRow+",
  group: "blockContent",
  tableRole: "table",
  isolating: true,
  marks() {
    return suggestionMarks(this.editor);
  },
});

const BlockTableCellContent = Node.create({
  name: "blockTableCellContent",
  content: `${BLOCK_GROUP_CHILD_GROUP}+`,
  isolating: true,
});

/** Ready-to-register spec for tables containing ordinary blocks in their cells. */
export const blockTable = createBlockSpecFromTiptapNode(
  { node: TiptapBlockTable, type: "blockTable", content: "table" },
  tablePropSchema,
  [
    tableExtensions(),
    createExtension({
      key: "block-table-cell-content",
      tiptapExtensions: [BlockTableCellContent],
    }),
  ],
);

type BlockTableDefaults = Omit<typeof defaultBlockSpecs, "table"> & {
  blockTable: typeof blockTable;
};

/**
 * Schema builder with block tables in place of simple tables by default.
 * The built-in block table requires an ordinary inline `paragraph` for empty cells.
 *
 * @example
 * import { TableBlockSchema } from "@blocknote/core/blocks/block-table";
 * const schema = TableBlockSchema.create();
 */
export const TableBlockSchema = {
  create<
    BSpecs extends BlockSpecs | undefined = undefined,
    ISpecs extends InlineContentSpecs | undefined = undefined,
    SSpecs extends StyleSpecs | undefined = undefined,
  >(options?: {
    blockSpecs?: BSpecs;
    inlineContentSpecs?: ISpecs;
    styleSpecs?: SSpecs;
  }) {
    const { table: _table, ...otherDefaults } = defaultBlockSpecs;
    return BlockNoteSchema.create<
      BSpecs extends undefined ? BlockTableDefaults : NonNullable<BSpecs>,
      ISpecs,
      SSpecs
    >({
      ...options,
      blockSpecs: (options?.blockSpecs ?? {
        ...otherDefaults,
        blockTable,
      }) as BSpecs extends undefined ? BlockTableDefaults : NonNullable<BSpecs>,
    });
  },
};
