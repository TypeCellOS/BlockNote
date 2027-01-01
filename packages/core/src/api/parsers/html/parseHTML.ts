import { DOMParser, Schema } from "prosemirror-model";
import { normalizeImportedTables } from "../../../blocks/Table/normalizeImportedTables.js";
import {
  BlockSchema,
  InlineContentSchema,
  StyleSchema,
} from "../../../schema/index.js";

import { Block } from "../../../blocks/defaultBlocks.js";
import { detachedDoc } from "../../../util/detachedDoc.js";
import { EMPTY_BLOCK_PLACEHOLDER } from "../../exporters/html/util/serializeBlocksExternalHTML.js";
import { nodeToBlock } from "../../nodeConversions/nodeToBlock.js";
import { moveImagesOutOfText } from "./util/imagesInText.js";
import { normalizeNestedLists } from "./util/nestedLists.js";
import { preprocessHTMLWhitespace } from "./util/normalizeWhitespace.js";

/**
 * Removes the placeholder character that the external HTML exporter inserts
 * into empty inline-content blocks (see `EMPTY_BLOCK_PLACEHOLDER`). The
 * placeholder keeps such blocks from being dropped while the HTML is parsed;
 * stripping it here lets the block round trip back to genuinely empty content.
 */
function stripEmptyBlockPlaceholder(content: any[]): any[] {
  const stripped: any[] = [];

  for (const item of content) {
    if (item.type === "text") {
      const text = item.text.split(EMPTY_BLOCK_PLACEHOLDER).join("");
      if (text.length > 0) {
        stripped.push({ ...item, text });
      }
    } else if (Array.isArray(item.content)) {
      // Links and custom inline content that hold nested styled text.
      stripped.push({
        ...item,
        content: stripEmptyBlockPlaceholder(item.content),
      });
    } else {
      stripped.push(item);
    }
  }

  return stripped;
}

/**
 * Recursively removes export placeholders and limits imported table headers to
 * the first row and column, mutating the parsed blocks in place.
 */
function normalizeImportedBlockContent(blocks: Block<any, any, any>[]) {
  for (const block of blocks) {
    if (Array.isArray(block.content)) {
      (block as any).content = stripEmptyBlockPlaceholder(block.content);
    } else if (block.content?.type === "tableContent") {
      // Match the table UI: only the first row/column can be headers.
      // Keep every cell, but import additional headers as ordinary cells.
      if (block.content.headerRows !== undefined) {
        block.content.headerRows = Math.min(block.content.headerRows, 1);
      }
      if (block.content.headerCols !== undefined) {
        block.content.headerCols = Math.min(block.content.headerCols, 1);
      }
      for (const row of block.content.rows) {
        for (const [index, cell] of row.cells.entries()) {
          if (Array.isArray(cell)) {
            row.cells[index] = stripEmptyBlockPlaceholder(cell);
          } else {
            cell.content = stripEmptyBlockPlaceholder(cell.content);
          }
        }
      }
    } else if (block.content?.type === "blockTableContent") {
      for (const row of block.content.rows) {
        for (const cell of row.cells) {
          normalizeImportedBlockContent(cell.content);
        }
      }
    }
    if (block.children.length > 0) {
      normalizeImportedBlockContent(block.children);
    }
  }
}

/**
 * Parses HTML into BlockNote blocks using the supplied schema, repairing table
 * structure before block conversion and normalizing imported content afterward.
 */
export function HTMLToBlocks<
  BSchema extends BlockSchema,
  I extends InlineContentSchema,
  S extends StyleSchema,
>(
  html: string,
  pmSchema: Schema,
  { fillEmpty = false }: { fillEmpty?: boolean } = {},
): Block<BSchema, I, S>[] {
  const htmlNode = detachedDoc().createElement("div");
  htmlNode.innerHTML = html;
  // Lift images before list normalization so a nested list after an image
  // stays in its item. Without an image block, keep the surrounding text together.
  if (pmSchema.nodes["image"]) {
    moveImagesOutOfText(htmlNode, {
      // With both table types in the schema, the HTML parses as a simple table.
      cellsHoldBlocks:
        !!pmSchema.nodes["blockTable"] && !pmSchema.nodes["table"],
    });
  }
  normalizeNestedLists(htmlNode);
  preprocessHTMLWhitespace(htmlNode);
  const parser = DOMParser.fromSchema(pmSchema);

  // Other approach might be to use
  // const doc = pmSchema.nodes["doc"].createAndFill()!;
  // and context: doc.resolve(3),

  const blockGroup = pmSchema.nodes["blockGroup"];
  const parsedNode = parser.parse(htmlNode, {
    topNode: blockGroup.create(),
    // After the first `blockGroupChild`, the group allows zero or more
    // children instead of one or more. Use that match for an HTML fragment.
    topMatch: fillEmpty
      ? undefined
      : (blockGroup.contentMatch.matchType(pmSchema.nodes["blockContainer"]) ??
        undefined),
  });
  const parentNode = normalizeImportedTables(parsedNode);

  const blocks: Block<BSchema, I, S>[] = [];

  for (let i = 0; i < parentNode.childCount; i++) {
    blocks.push(nodeToBlock(parentNode.child(i), parentNode));
  }

  normalizeImportedBlockContent(blocks);

  return blocks;
}
