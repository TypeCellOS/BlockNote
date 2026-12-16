import type { JSONContent } from "@tiptap/core";
import UniqueID from "../../extensions/tiptap-extensions/UniqueID/UniqueID.js";
import type { blockTable } from "../block-table.js";
import type { Block, DefaultBlockSchema } from "../defaultBlocks.js";
import { defaultProps } from "../defaultProps.js";

type MixedSchema = DefaultBlockSchema & {
  blockTable: typeof blockTable.config;
};
type MigratedBlock = Block<Omit<MixedSchema, "table">>;

/** Rewrite saved `editor.document` JSON, including tables nested in children or cells. */
export function migrateTablesToBlockTables(
  blocks: readonly Block<MixedSchema>[],
): MigratedBlock[] {
  return blocks.map((block): MigratedBlock => {
    const children = migrateTablesToBlockTables(block.children);
    if (block.type === "blockTable") {
      return {
        ...block,
        children,
        content: {
          ...block.content,
          rows: block.content.rows.map((row) => ({
            cells: row.cells.map((cell) => ({
              ...cell,
              content: migrateTablesToBlockTables(cell.content),
            })),
          })),
        },
      };
    }
    if (block.type !== "table") {
      return { ...block, children };
    }
    const props = {
      backgroundColor: defaultProps.backgroundColor.default,
      textColor: defaultProps.textColor.default,
      textAlignment: defaultProps.textAlignment.default,
    };
    return {
      ...block,
      children,
      type: "blockTable",
      content: {
        ...block.content,
        type: "blockTableContent",
        rows: block.content.rows.map((row) => ({
          cells: row.cells.map((cell) => ({
            type: "blockTableCell",
            props: Array.isArray(cell)
              ? { ...props, colspan: 1, rowspan: 1 }
              : cell.props,
            content: [
              {
                id: UniqueID.options.generateID(),
                type: "paragraph",
                props: { ...props },
                children: [],
                content: Array.isArray(cell) ? cell : cell.content,
              },
            ],
          })),
        })),
      },
    };
  });
}

/** Rewrite saved `editor.prosemirrorState.doc.toJSON()` before loading it with the new schema. */
export function migrateProseMirrorTablesToBlockTables(
  node: JSONContent,
): JSONContent {
  if (!node.content) {
    return node;
  }
  if (
    (node.type === "tableCell" || node.type === "tableHeader") &&
    node.content.every((child) => child.type === "tableParagraph")
  ) {
    return {
      ...node,
      content: [
        {
          type: "blockTableCellContent",
          content: node.content.map((p) => ({
            type: "blockContainer",
            attrs: { id: UniqueID.options.generateID() },
            content: [{ ...p, type: "paragraph" }],
          })),
        },
      ],
    };
  }
  return {
    ...node,
    type: node.type === "table" ? "blockTable" : node.type,
    content: node.content.map(migrateProseMirrorTablesToBlockTables),
  };
}
