import { Fragment, Mark, Node, Schema } from "@tiptap/pm/model";

import UniqueID from "../../extensions/tiptap-extensions/UniqueID/UniqueID.js";
import type {
  BlockSchema,
  InlineContentSchema,
  PartialBlockTableCell,
  PartialBlockTableContent,
  PartialCustomInlineContentFromConfig,
  PartialInlineContent,
  PartialLink,
  PartialTableContent,
  StyleSchema,
  StyledText,
} from "../../schema/index.js";

import type { PartialBlock } from "../../blocks/defaultBlocks.js";
import {
  isPartialLinkInlineContent,
  isStyledTextInlineContent,
} from "../../schema/inlineContent/types.js";
import {
  createBlockGroup,
  isLayoutNode,
} from "../../schema/blocks/children.js";
import { isPartialTableCell } from "../../util/table.js";
import { UnreachableCaseError } from "../../util/typescript.js";
import { getStyleSchema, isPlainContentNodeType } from "../pmUtil.js";

/** Convert BlockNote styles to their schema's ProseMirror marks. */
export function stylesToMarks(
  styles: Readonly<Record<string, string | boolean | undefined>>,
  schema: Schema,
  styleSchema: StyleSchema,
): Mark[] {
  const marks: Mark[] = [];

  for (const [style, value] of Object.entries(styles)) {
    const config = styleSchema[style];
    if (!config) {
      throw new Error(`style ${style} not found in styleSchema`);
    }

    if (config.propSchema === "boolean") {
      if (value) {
        marks.push(schema.mark(style));
      }
    } else if (config.propSchema === "string") {
      if (value) {
        marks.push(schema.mark(style, { stringValue: value }));
      }
    } else {
      throw new UnreachableCaseError(config.propSchema);
    }
  }

  return marks;
}

/** Convert styled text to nodes without discarding its existing styles. */
function styledTextToNodes<T extends StyleSchema>(
  styledText: StyledText<T>,
  schema: Schema,
  styleSchema: T,
  blockType?: string,
): Node[] {
  const marks = stylesToMarks(styledText.styles || {}, schema, styleSchema);

  // Backwards compat: old BlockNote JSON may carry formatting marks (e.g. bold)
  // on a block whose content type is now "plain". Those marks aren't allowed on
  // the node, and would make `createChecked` throw when the block is assembled.
  // Drop them here (for plain blocks only) — comment/suggestion (annotation)
  // marks are allowed and kept by `allowedMarks`.
  const allowedMarks =
    blockType &&
    schema.nodes[blockType] &&
    isPlainContentNodeType(schema, schema.nodes[blockType])
      ? [...schema.nodes[blockType].allowedMarks(marks)]
      : marks;

  // Plain content nodes hold raw text — including newlines —
  // rather than inline content, so they can't contain `hardBreak` nodes. Keep
  // newlines as text characters for them instead of splitting into hard breaks.
  const parseHardBreaks =
    !blockType || !isPlainContentNodeType(schema, schema.nodes[blockType]);

  if (!parseHardBreaks) {
    return styledText.text.length > 0
      ? [schema.text(styledText.text, allowedMarks)]
      : [];
  }

  return (
    styledText.text
      // Splits text & line breaks.
      .split(/(\n)/g)
      // If the content ends with a line break, an empty string is added to the
      // end, which this removes.
      .filter((text) => text.length > 0)
      // Converts text & line breaks to nodes.
      .map((text) => {
        if (text === "\n") {
          return schema.nodes["hardBreak"].createChecked();
        } else {
          return schema.text(text, allowedMarks);
        }
      })
  );
}

/**
 * Converts a Link inline content element to
 * prosemirror text nodes with the appropriate marks
 */
function linkToNodes(
  link: PartialLink<StyleSchema>,
  schema: Schema,
  styleSchema: StyleSchema,
): Node[] {
  const linkMark = schema.marks.link.create({
    href: link.href,
  });

  return styledTextArrayToNodes(link.content, schema, styleSchema).map(
    (node) => {
      if (node.type.name === "text") {
        return node.mark([...node.marks, linkMark]);
      }

      if (node.type.name === "hardBreak") {
        return node;
      }
      throw new Error("unexpected node type");
    },
  );
}

/**
 * Converts an array of StyledText inline content elements to
 * prosemirror text nodes with the appropriate marks
 */
function styledTextArrayToNodes<S extends StyleSchema>(
  content: string | StyledText<S>[],
  schema: Schema,
  styleSchema: S,
  blockType?: string,
): Node[] {
  const nodes: Node[] = [];

  if (typeof content === "string") {
    nodes.push(
      ...styledTextToNodes(
        { type: "text", text: content, styles: {} },
        schema,
        styleSchema,
        blockType,
      ),
    );
    return nodes;
  }

  for (const styledText of content) {
    nodes.push(
      ...styledTextToNodes(styledText, schema, styleSchema, blockType),
    );
  }
  return nodes;
}

/**
 * converts an array of inline content elements to prosemirror nodes
 */
export function inlineContentToNodes<
  I extends InlineContentSchema,
  S extends StyleSchema,
>(
  blockContent: PartialInlineContent<I, S>,
  schema: Schema,
  blockType?: string,
  styleSchema: S = getStyleSchema(schema),
): Node[] {
  const nodes: Node[] = [];

  for (const content of blockContent) {
    if (typeof content === "string") {
      nodes.push(
        ...styledTextArrayToNodes(content, schema, styleSchema, blockType),
      );
    } else if (isPartialLinkInlineContent(content)) {
      nodes.push(...linkToNodes(content, schema, styleSchema));
    } else if (isStyledTextInlineContent(content)) {
      nodes.push(
        ...styledTextArrayToNodes([content], schema, styleSchema, blockType),
      );
    } else {
      nodes.push(
        blockOrInlineContentToContentNode(content, schema, styleSchema),
      );
    }
  }
  return nodes;
}

/**
 * Converts simple or block table content into ProseMirror rows.
 */
export function tableContentToNodes<
  B extends BlockSchema,
  I extends InlineContentSchema,
  S extends StyleSchema,
>(
  tableContent: PartialTableContent<I, S> | PartialBlockTableContent<B, I, S>,
  schema: Schema,
  styleSchema: StyleSchema = getStyleSchema(schema),
): Node[] {
  const rowNodes: Node[] = [];
  // Header rows and columns are used to determine the type of the cell
  // If headerRows is 1, then the first row is a header row
  const headerRows = new Array(tableContent.headerRows ?? 0).fill(true);
  // If headerCols is 1, then the first column is a header column
  const headerCols = new Array(tableContent.headerCols ?? 0).fill(true);

  const columnWidths: (number | undefined)[] = tableContent.columnWidths ?? [];
  // Before there is a ProseMirror table, only active rowspans are needed
  // to place cells at their logical columns.
  const occupiedUntilRow: (number | undefined)[] = [];

  for (let rowIndex = 0; rowIndex < tableContent.rows.length; rowIndex++) {
    const row = tableContent.rows[rowIndex];
    const columnNodes: Node[] = [];
    const isHeaderRow = headerRows[rowIndex];
    let column = 0;
    for (const cell of row.cells) {
      const isBlockCell = isBlockTableCell(cell);
      const cellProps =
        isBlockCell || isPartialTableCell(cell) ? cell.props : undefined;
      const colspan = cellProps?.colspan ?? 1;
      const rowspan = cellProps?.rowspan ?? 1;
      const endRow = rowIndex + rowspan;
      if (
        !Number.isInteger(colspan) ||
        !Number.isInteger(rowspan) ||
        colspan < 1 ||
        rowspan < 1 ||
        endRow > tableContent.rows.length
      ) {
        throw new Error("Table cell span is out of bounds");
      }

      while ((occupiedUntilRow[column] ?? 0) > rowIndex) {
        column++;
      }
      const startColumn = column;
      for (; column < startColumn + colspan; column++) {
        if ((occupiedUntilRow[column] ?? 0) > rowIndex) {
          throw new Error(`Table cell spans overlap at ${rowIndex},${column}`);
        }
        occupiedUntilRow[column] = endRow;
      }

      // Widths are stored on cells using 0 for unset columns inside a span,
      // and null when the entire cell has no set widths.
      const spanWidths = Array.from(
        { length: colspan },
        (_, i) => columnWidths[startColumn + i] ?? 0,
      );
      const colwidth = spanWidths.some(Boolean) ? spanWidths : null;
      const isHeaderCol = headerCols[startColumn];
      const body = isBlockCell
        ? schema.nodes.blockTableCellContent.createChecked(
            undefined,
            (cell.content?.length ? cell.content : [{ type: "paragraph" }]).map(
              (block) => blockToNode(block, schema, styleSchema),
            ),
          )
        : simpleTableCellBody(cell, schema, styleSchema);

      const cellNode = schema.nodes[
        isHeaderCol || isHeaderRow ? "tableHeader" : "tableCell"
      ].createChecked({ ...cellProps, colwidth }, body);
      columnNodes.push(cellNode);
    }

    const rowNode = schema.nodes["tableRow"].createChecked({}, columnNodes);
    rowNodes.push(rowNode);
  }
  return rowNodes;
}

function isBlockTableCell<I extends InlineContentSchema, S extends StyleSchema>(
  cell:
    | PartialBlockTableCell<any, I, S>
    | PartialTableContent<I, S>["rows"][number]["cells"][number],
): cell is PartialBlockTableCell<any, I, S> {
  return (
    typeof cell === "object" &&
    cell !== null &&
    "type" in cell &&
    cell.type === "blockTableCell"
  );
}

function simpleTableCellBody<
  I extends InlineContentSchema,
  S extends StyleSchema,
>(
  cell: PartialTableContent<I, S>["rows"][number]["cells"][number],
  schema: Schema,
  styleSchema: StyleSchema,
) {
  const content = isPartialTableCell(cell) ? cell.content : cell;
  const nodes = !content
    ? undefined
    : typeof cell === "string"
      ? schema.text(cell)
      : inlineContentToNodes(content, schema, "tableParagraph", styleSchema);
  return schema.nodes.tableParagraph.createChecked(undefined, nodes);
}

/**
 * Converts a block's (or custom inline content element's) `content` field to a
 * `blockContent` (or custom inline content) prosemirror node.
 */
function blockOrInlineContentToContentNode(
  block:
    | PartialBlock<any, any, any>
    | PartialCustomInlineContentFromConfig<any, any>,
  schema: Schema,
  styleSchema: StyleSchema,
): Node {
  let contentNode: Node;
  let type = block.type;

  // TODO: needed? came from previous code
  if (type === undefined) {
    type = "paragraph";
  }

  if (!schema.nodes[type]) {
    throw new Error(`node type ${type} not found in schema`);
  }

  if (!block.content) {
    contentNode = schema.nodes[type].createChecked(block.props);
  } else if (typeof block.content === "string") {
    const nodes = inlineContentToNodes(
      [block.content],
      schema,
      type,
      styleSchema,
    );
    contentNode = schema.nodes[type].createChecked(block.props, nodes);
  } else if (Array.isArray(block.content)) {
    const nodes = inlineContentToNodes(
      block.content,
      schema,
      type,
      styleSchema,
    );
    contentNode = schema.nodes[type].createChecked(block.props, nodes);
  } else if (
    block.content.type === "tableContent" ||
    block.content.type === "blockTableContent"
  ) {
    const nodes = tableContentToNodes(block.content, schema, styleSchema);
    contentNode = schema.nodes[type].createChecked(block.props, nodes);
  } else {
    throw new UnreachableCaseError(block.content);
  }
  return contentNode;
}

// `createAndFill` fills with schema defaults, which leaves `id: null`. Always
// rebuilds: the only inputs are freshly created nodes, so there is no shared
// structure worth preserving.
function withGeneratedIds(node: Node): Node {
  if (node.isText) {
    return node;
  }

  const children: Node[] = [];
  node.forEach((child) => children.push(withGeneratedIds(child)));

  const needsId = node.type.isInGroup("bnBlock") && node.attrs.id === null;
  return node.type.create(
    needsId ? { ...node.attrs, id: UniqueID.options.generateID() } : node.attrs,
    Fragment.from(children),
    node.marks,
  );
}

/**
 * Converts a BlockNote block to a Prosemirror node.
 */
export function blockToNode(
  block: PartialBlock<any, any, any>,
  schema: Schema,
  styleSchema: StyleSchema = getStyleSchema(schema),
) {
  let id = block.id;

  if (id === undefined) {
    id = UniqueID.options.generateID();
  }

  const children: Node[] = [];

  if (block.children) {
    for (const child of block.children) {
      children.push(blockToNode(child, schema, styleSchema));
    }
  }

  const isBlockContent =
    !block.type || // can happen if block.type is not defined (this should create the default node)
    schema.nodes[block.type].isInGroup("blockContent");

  if (isBlockContent) {
    const contentNode = blockOrInlineContentToContentNode(
      block,
      schema,
      styleSchema,
    );

    const groupNode =
      children.length > 0 ? createBlockGroup(schema, children) : undefined;

    return schema.nodes["blockContainer"].createChecked(
      {
        id: id,
        ...block.props,
      },
      groupNode ? [contentNode, groupNode] : contentNode,
    );
  } else if (isLayoutNode(schema.nodes[block.type])) {
    const type = schema.nodes[block.type];
    const attrs = { id: id, ...block.props };

    // Fill missing children up to the configured minimum, including for an
    // explicit empty array. Generated descendants need block IDs as well.
    const node = type.createAndFill(attrs, children);
    if (!node) {
      throw new Error(
        `Cannot create block "${block.type}": its children don't fit its \`children\` config ` +
          `(it accepts \`${type.spec.content}\`).`,
      );
    }

    return withGeneratedIds(node);
  } else {
    throw new Error(
      `block type ${block.type} doesn't match blockContent or bnBlock group`,
    );
  }
}
