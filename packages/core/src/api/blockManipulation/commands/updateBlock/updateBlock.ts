import {
  Fragment,
  type NodeType,
  type Node as PMNode,
  Slice,
} from "prosemirror-model";
import { TextSelection, Transaction } from "prosemirror-state";
import { TableMap } from "prosemirror-tables";
import { ReplaceStep, Transform } from "prosemirror-transform";

import type { Block, PartialBlock } from "../../../../blocks/defaultBlocks.js";
import type {
  BlockIdentifier,
  BlockSchema,
  PartialBlockTableContent,
  PartialTableContent,
} from "../../../../schema/blocks/types.js";
import type { InlineContentSchema } from "../../../../schema/inlineContent/types.js";
import type { StyleSchema } from "../../../../schema/styles/types.js";
import { UnreachableCaseError } from "../../../../util/typescript.js";
import {
  type BlockInfo,
  getBlockInfoAt,
} from "../../../getBlockInfoFromPos.js";
import {
  blockToNode,
  inlineContentToNodes,
  tableContentToNodes,
} from "../../../nodeConversions/blockToNode.js";
import { nodeToBlock } from "../../../nodeConversions/nodeToBlock.js";
import { getNodeById } from "../../../nodeUtil.js";
import { getBlockSchema, getPmSchema } from "../../../pmUtil.js";
import {
  createBlockGroup,
  isLayoutNode,
} from "../../../../schema/blocks/children.js";

// for compatibility with tiptap. TODO: remove as we want to remove dependency on tiptap command interface
export const updateBlockCommand = <
  BSchema extends BlockSchema,
  I extends InlineContentSchema,
  S extends StyleSchema,
>(
  posBeforeBlock: number,
  block: PartialBlock<BSchema, I, S>,
) => {
  return ({
    tr,
    dispatch,
  }: {
    tr: Transaction;
    dispatch?: () => void;
  }): boolean => {
    if (dispatch) {
      updateBlockTr(tr, posBeforeBlock, block);
    }
    return true;
  };
};

export function updateBlockTr<
  BSchema extends BlockSchema,
  I extends InlineContentSchema,
  S extends StyleSchema,
>(
  tr: Transform | Transaction,
  posBeforeBlock: number,
  block: PartialBlock<BSchema, I, S>,
  replaceFromPos?: number,
  replaceToPos?: number,
) {
  // Positions in `blockInfo` are valid in the doc as it stands now, i.e.
  // after any steps the caller already added to `tr`. Remapping them through
  // the whole `tr.mapping` would apply those caller steps twice, so
  // `restoreCellAnchor` maps through only the steps added below.
  const stepsBefore = tr.mapping.maps.length;
  const blockInfo = getBlockInfoAt(tr.doc, posBeforeBlock);

  const cellAnchor =
    blockInfo.hasContent && blockInfo.blockNoteType === "table"
      ? captureCellAnchor(tr)
      : null;

  const pmSchema = getPmSchema(tr);

  if (
    replaceFromPos !== undefined &&
    replaceToPos !== undefined &&
    replaceFromPos > replaceToPos
  ) {
    throw new Error("Invalid replaceFromPos or replaceToPos");
  }

  const oldBlockType = blockInfo.blockNoteType;
  const newBlockType = block.type || oldBlockType;
  const newNodeType = pmSchema.nodes[newBlockType];
  const newBnBlockNodeType = newNodeType.isInGroup("bnBlock")
    ? newNodeType
    : pmSchema.nodes["blockContainer"];

  const expectedTableContent =
    newBlockType === "table"
      ? "tableContent"
      : newBlockType === "blockTable"
        ? "blockTableContent"
        : undefined;
  const changesTableFamily =
    (oldBlockType === "table" && newBlockType === "blockTable") ||
    (oldBlockType === "blockTable" && newBlockType === "table");
  const { content } = block;
  const tableContent:
    | PartialTableContent<I, S>
    | PartialBlockTableContent<BSchema, I, S>
    | undefined =
    content && typeof content === "object" && "type" in content
      ? content
      : undefined;
  // Only a family change requires a grid when the update omits one.
  if (
    expectedTableContent &&
    tableContent?.type !== expectedTableContent &&
    (tableContent || changesTableFamily)
  ) {
    throw new Error(`"${newBlockType}" requires ${expectedTableContent}`);
  }

  // Both roots accept tableRow+, but their cells hold different content.
  // Rebuild on a family change or an explicit rich grid replacement, validating
  // before changing children in case the caller catches the error.
  const replacementTable =
    blockInfo.hasContent &&
    tableContent &&
    (changesTableFamily || tableContent.type === "blockTableContent")
      ? newNodeType.createChecked(
          { ...blockInfo.content.node.attrs, ...block.props },
          tableContentToNodes(tableContent, pmSchema),
        )
      : undefined;

  const replaceFromOffset =
    blockInfo.hasContent &&
    replaceFromPos !== undefined &&
    replaceFromPos >= blockInfo.contentStart &&
    replaceFromPos <= blockInfo.contentEnd
      ? replaceFromPos - blockInfo.contentStart
      : undefined;

  const replaceToOffset =
    blockInfo.hasContent &&
    replaceToPos !== undefined &&
    replaceToPos >= blockInfo.contentStart &&
    replaceToPos <= blockInfo.contentEnd
      ? replaceToPos - blockInfo.contentStart
      : undefined;

  // Rebuild when the block's shape changes or a layout block's existing children
  // cannot satisfy the new type (e.g. changing to a pair requiring two children).
  if (
    blockInfo.hasContent !== newNodeType.isInGroup("blockContent") ||
    (!blockInfo.hasContent &&
      !newNodeType.validContent(blockInfo.block.node.content))
  ) {
    const existingBlock: Block<any, any, any> = nodeToBlock(
      blockInfo.block.node,
      tr.doc,
    );
    const targetConfig = getBlockSchema(pmSchema)[newBlockType];
    let content: PartialBlock<any, any, any>["content"];
    const children: PartialBlock<any, any, any>[] = [...existingBlock.children];
    if (Array.isArray(existingBlock.content) && existingBlock.content.length) {
      if (
        targetConfig.content === "inline" ||
        targetConfig.content === "plain"
      ) {
        content = existingBlock.content;
      } else if (isLayoutNode(newNodeType)) {
        children.unshift({ type: "paragraph", content: existingBlock.content });
      }
    }

    const replacementNode = blockToNode(
      {
        // The rebuilt block keeps its id, so references to it stay valid.
        id: existingBlock.id,
        ...(content ? { content } : {}),
        // Omit empty children so a new layout block can seed its required children.
        ...(children.length > 0 ? { children } : {}),
        ...block,
      },
      pmSchema,
    );
    replacementNode.check(); // `blockToNode` is lenient; validate before mutating the doc

    // Validate the parent too: a valid column still cannot replace a root block.
    const $oldPos = tr.doc.resolve(blockInfo.block.beforePos);
    if (
      !$oldPos.parent.canReplace(
        $oldPos.index(),
        $oldPos.index(),
        Fragment.from(replacementNode),
      )
    ) {
      throw new Error(
        `Cannot update block to "${newBlockType}": a "${$oldPos.parent.type.name}" doesn't accept it`,
      );
    }

    tr.replaceWith(
      blockInfo.block.beforePos,
      blockInfo.block.afterPos,
      replacementNode,
    );

    return;
  }

  updateChildren(block, tr, blockInfo);

  if (blockInfo.hasContent) {
    if (
      replacementTable &&
      (changesTableFamily ||
        (replaceFromOffset === undefined && replaceToOffset === undefined))
    ) {
      tr.replaceWith(
        blockInfo.content.beforePos,
        blockInfo.content.afterPos,
        replacementTable,
      );
    } else {
      updateBlockContentNode(
        block,
        tr,
        pmSchema.nodes[oldBlockType],
        newNodeType,
        blockInfo,
        replaceFromOffset,
        replaceToOffset,
      );
    }
  }

  // Adds all provided props as attributes to the parent blockContainer node too, and also preserves existing

  // attributes. Uses minimal steps so that an unchanged container (e.g. when
  // only children or content changed) doesn't emit a step at all.
  setNodeMarkupMinimal(tr, blockInfo.block.beforePos, newBnBlockNodeType, {
    ...block.props,
  });

  if (cellAnchor && blockInfo.hasContent) {
    restoreCellAnchor(
      tr,
      tr.mapping.slice(stepsBefore).map(blockInfo.content.beforePos),
      cellAnchor,
    );
  }
}

function updateBlockContentNode<
  BSchema extends BlockSchema,
  I extends InlineContentSchema,
  S extends StyleSchema,
>(
  block: PartialBlock<BSchema, I, S>,
  tr: Transform,
  oldNodeType: NodeType,
  newNodeType: NodeType,
  blockInfo: Extract<BlockInfo, { hasContent: true }>,
  replaceFromOffset?: number,
  replaceToOffset?: number,
) {
  const pmSchema = getPmSchema(tr);
  let content: PMNode[] | "keep" = "keep";

  // Has there been any custom content provided?
  if (block.content) {
    if (typeof block.content === "string") {
      // Adds a single text node with no marks to the content.
      content = inlineContentToNodes(
        [block.content],
        pmSchema,
        newNodeType.name,
      );
    } else if (Array.isArray(block.content)) {
      // Adds a text node with the provided styles converted into marks to the content,
      // for each InlineContent object.
      content = inlineContentToNodes(block.content, pmSchema, newNodeType.name);
    } else if (
      block.content.type === "tableContent" ||
      block.content.type === "blockTableContent"
    ) {
      content = tableContentToNodes(block.content, pmSchema);
    } else {
      throw new UnreachableCaseError(block.content);
    }
  } else {
    // no custom content has been provided, use existing content IF possible
    // Since some block types contain inline content and others don't,
    // we either need to call setNodeMarkup to just update type &
    // attributes, or replaceWith to replace the whole content.
    const oldContent = blockInfo.content.node.content;
    if (oldNodeType.spec.content === "") {
      // keep old content, because it's empty anyway and should be compatible with
      // any newContentType
    } else if (newNodeType.spec.content === oldNodeType.spec.content) {
      // keep old content, because the content type is the same and should be compatible
    } else if (newNodeType.validContent(oldContent)) {
      // The content-type strings differ (e.g. "inline*" vs a plain block's
      // "text*"), but the existing content is still valid for the new type
      // (e.g. plain, unstyled text), so keep it rather than clearing it.
    } else if (newNodeType.inlineContent && oldNodeType.inlineContent) {
      // Both blocks hold text, but the existing content isn't directly valid
      // for the new type (e.g. converting styled/complex inline content into a
      // plain block that disallows formatting marks and inline nodes). Preserve
      // the text, dropping the styling the new type can't represent.
      const text = blockInfo.content.node.textContent;
      content = text.length > 0 ? [pmSchema.text(text)] : [];
    } else {
      // the content type changed and is incompatible, replace the previous content
      content = [];
    }
  }

  // Now, changes the content node type and adds the provided props
  // as attributes. Also preserves all existing attributes that are
  // compatible with the new type.
  //
  // Use either setNodeMarkup or replaceWith depending on whether the
  // content is being replaced or not.
  if (content === "keep") {
    // only update the type and attributes, keeping the content as-is
    setNodeMarkupMinimal(tr, blockInfo.content.beforePos, newNodeType, {
      ...block.props,
    });
  } else if (replaceFromOffset !== undefined || replaceToOffset !== undefined) {
    // Update the markup of the containing node, then get its (possibly shifted)
    // position back.
    const contentBeforePos = setNodeMarkupMinimalAndRemap(
      tr,
      blockInfo.content.beforePos,
      newNodeType,
      { ...block.props },
    );

    const start = contentBeforePos + 1 + (replaceFromOffset ?? 0);
    const end =
      contentBeforePos +
      1 +
      (replaceToOffset ?? blockInfo.content.node.content.size);

    // for content like table cells (where the blockcontent has nested PM nodes),
    // we need to figure out the correct openStart and openEnd for the slice when replacing

    const contentDepth = tr.doc.resolve(contentBeforePos).depth;
    const startDepth = tr.doc.resolve(start).depth;
    const endDepth = tr.doc.resolve(end).depth;

    tr.replace(
      start,
      end,
      new Slice(
        Fragment.from(content),
        startDepth - contentDepth - 1,
        endDepth - contentDepth - 1,
      ),
    );
  } else if (
    newNodeType === oldNodeType ||
    newNodeType.validContent(blockInfo.content.node.content)
  ) {
    // The new type can hold the existing content, so we can update the markup
    // first and then diff the content. This keeps both steps minimal.
    //
    // First update the markup (type & attributes) of the content node using
    // minimal steps (avoids replacing the whole node just to change attrs), then
    // get its (possibly shifted) position back.
    const contentBeforePos = setNodeMarkupMinimalAndRemap(
      tr,
      blockInfo.content.beforePos,
      newNodeType,
      { ...block.props },
    );

    // Then replace only the part of the content that actually changed, keeping
    // any shared prefix/suffix untouched.
    replaceContentMinimal(tr, contentBeforePos, Fragment.from(content));
  } else {
    // The content type is incompatible with the new node type (e.g. switching
    // between inline content, table content, and no content). We can't update
    // the markup in-place, so replace the whole content node atomically.
    tr.replaceWith(
      blockInfo.content.beforePos,
      blockInfo.content.afterPos,
      newNodeType.createChecked(
        {
          ...blockInfo.content.node.attrs,
          ...block.props,
        },
        content,
      ),
    );
  }
}

/**
 * Replaces the content of the node at `nodePos` with `newContent`, only
 * touching the range that actually differs between the old and new content.
 *
 * - For textblocks (inline content), this diffs at the character level using
 *   `Fragment.findDiffStart`/`findDiffEnd`, so e.g. changing a single word only
 *   replaces that word rather than the entire paragraph.
 * - For nested content (like tables or blockGroups), the diff is snapped to
 *   whole top-level children (rows / blocks), so only the changed children are
 *   replaced while unchanged leading/trailing children are left untouched.
 */
function replaceContentMinimal(
  tr: Transform,
  nodePos: number,
  newContent: Fragment,
) {
  const node = tr.doc.nodeAt(nodePos);
  if (!node) {
    throw new RangeError("No node at given position");
  }

  const oldContent = node.content;
  // Position of the first child inside the node.
  const contentStart = nodePos + 1;

  if (node.isTextblock) {
    // Inline content: diff at the character/token level. A flat slice (no open
    // depth) is valid because the children are inline leaves.
    const diffStart = oldContent.findDiffStart(newContent);
    if (diffStart === null) {
      return;
    }

    // `findDiffEnd` returns ends in TWO separate coordinate systems: `a` is an
    // offset into the OLD content, `b` is an offset into the NEW content. They
    // are NOT interchangeable when the two fragments differ in size.
    const diffEnd = oldContent.findDiffEnd(newContent)!;
    let { a: oldEnd, b: newEnd } = diffEnd;

    // The shared prefix (`diffStart`) and shared suffix can overlap, e.g. when
    // inserting/deleting a run of text at a boundary. When that happens an end
    // can fall before `diffStart`. Push the ends forward so neither precedes the
    // shared prefix, keeping the OLD and NEW ranges aligned by the same amount
    // (each coordinate system is checked independently, then the larger shift is
    // applied to both so the suffix stays in sync).
    const shift = Math.max(0, diffStart - oldEnd, diffStart - newEnd);
    if (shift > 0) {
      oldEnd += shift;
      newEnd += shift;
    }

    tr.replace(
      // OLD-doc range to remove: uses old-content offsets.
      contentStart + diffStart,
      contentStart + oldEnd,
      // Replacement: cut the NEW content using new-content offsets. `diffStart`
      // is valid here because it lies within the shared prefix (identical in
      // both fragments), and `newEnd` is a new-content offset.
      new Slice(newContent.cut(diffStart, newEnd), 0, 0),
    );
    return;
  }

  // Nested/block content (table rows, child blocks, ...): snap the diff to whole
  // top-level children so the replacement slice is always a valid sequence of
  // complete children (open depth 0).
  const oldChildCount = oldContent.childCount;
  const newChildCount = newContent.childCount;

  // Number of identical leading children.
  let startIndex = 0;
  while (
    startIndex < oldChildCount &&
    startIndex < newChildCount &&
    oldContent.child(startIndex).eq(newContent.child(startIndex))
  ) {
    startIndex++;
  }

  // Number of identical trailing children (not overlapping the shared prefix).
  let oldEndIndex = oldChildCount;
  let newEndIndex = newChildCount;
  while (
    oldEndIndex > startIndex &&
    newEndIndex > startIndex &&
    oldContent.child(oldEndIndex - 1).eq(newContent.child(newEndIndex - 1))
  ) {
    oldEndIndex--;
    newEndIndex--;
  }

  // Nothing changed.
  if (startIndex === oldEndIndex && startIndex === newEndIndex) {
    return;
  }

  // Convert child indices to document positions.
  let from = contentStart;
  for (let i = 0; i < startIndex; i++) {
    from += oldContent.child(i).nodeSize;
  }
  let to = from;
  for (let i = startIndex; i < oldEndIndex; i++) {
    to += oldContent.child(i).nodeSize;
  }

  // Collect the changed replacement children.
  const replacement: PMNode[] = [];
  for (let i = startIndex; i < newEndIndex; i++) {
    replacement.push(newContent.child(i));
  }

  // Use a strict ReplaceStep (rather than the lenient `tr.replace`) so that
  // invalid content for the parent node type (e.g. a columnList that would end
  // up with non-column children) throws instead of being silently coerced.
  tr.step(
    new ReplaceStep(from, to, new Slice(Fragment.from(replacement), 0, 0)),
  );
}

/**
 * Updates the type and/or attributes of the node at `pos` using the smallest
 * possible set of steps.
 *
 * - If neither the type nor any attribute changes, no step is emitted.
 * - If only attributes change (type stays the same), an `AttrStep` is emitted
 *   for each changed attribute. These are minimal steps that don't touch the
 *   node's content.
 * - If the type changes, `setNodeMarkup` is used, which keeps the node's content
 *   via a `ReplaceAroundStep`, except when converting a non-leaf into a leaf.
 */
function setNodeMarkupMinimal(
  tr: Transform,
  pos: number,
  newType: NodeType,
  newAttrs: Record<string, unknown>,
) {
  const node = tr.doc.nodeAt(pos);
  if (!node) {
    throw new RangeError("No node at given position");
  }

  // Only consider attributes that are actually valid for the target node type.
  // `block.props` may contain props that belong to the content node but not the
  // container (or vice versa), and these should be ignored here.
  const validAttrs = newType.spec.attrs ?? {};
  const filteredNewAttrs: Record<string, unknown> = {};
  for (const attr of Object.keys(newAttrs)) {
    if (attr in validAttrs) {
      filteredNewAttrs[attr] = newAttrs[attr];
    }
  }

  const mergedAttrs = { ...node.attrs, ...filteredNewAttrs };

  if (node.type === newType) {
    // Only emit AttrSteps for attributes that actually changed.
    for (const attr of Object.keys(mergedAttrs)) {
      if (mergedAttrs[attr] !== node.attrs[attr]) {
        tr.setNodeAttribute(pos, attr, mergedAttrs[attr]);
      }
    }
    return;
  }

  if (!node.isLeaf && newType.isLeaf) {
    // setNodeMarkup preserves a non-leaf's content gap via a ReplaceAroundStep.
    // After conversion to a leaf, that gap sits outside the node and the inverse
    // step fails its structure check. A leaf accepts only empty content, so
    // there is no gap to preserve: changing these two structural tokens into
    // one leaf token is the smallest possible replacement. Leave the enclosing
    // block container, its children, and adjacent blocks untouched. Use a strict
    // step so invalid parent content is rejected instead of fitted/coerced.
    tr.step(
      new ReplaceStep(
        pos,
        pos + node.nodeSize,
        new Slice(
          Fragment.from(
            newType.createChecked(mergedAttrs, node.content, node.marks),
          ),
          0,
          0,
        ),
      ),
    );
    return;
  }

  // Type changed - setNodeMarkup keeps the content via a ReplaceAroundStep.
  tr.setNodeMarkup(pos, newType, mergedAttrs);
}

/**
 * Applies a minimal markup update to the node at `pos`, then returns `pos`
 * re-mapped through only the steps that update added.
 *
 * `setNodeMarkupMinimal` may add a step (e.g. a ReplaceAroundStep when the node
 * type changes), which leaves the original `pos` stale. Because `tr` may already
 * contain steps from earlier ops (other `updateBlock` calls sharing the same
 * transaction), we map through only the steps added here — not the whole
 * `tr.mapping` — using a -1 (before) bias so the position stays anchored before
 * the node rather than being pushed past it.
 */
function setNodeMarkupMinimalAndRemap(
  tr: Transform,
  pos: number,
  newType: NodeType,
  newAttrs: Record<string, unknown>,
): number {
  const baseMapLen = tr.mapping.maps.length;
  setNodeMarkupMinimal(tr, pos, newType, newAttrs);
  return tr.mapping.slice(baseMapLen).map(pos, -1);
}

function updateChildren<
  BSchema extends BlockSchema,
  I extends InlineContentSchema,
  S extends StyleSchema,
>(block: PartialBlock<BSchema, I, S>, tr: Transform, blockInfo: BlockInfo) {
  const pmSchema = getPmSchema(tr);
  if (block.children !== undefined && block.children.length > 0) {
    const childNodes = block.children.map((child) => {
      const node = blockToNode(child, pmSchema);
      node.check(); // `blockToNode` is lenient; validate before mutating the doc
      return node;
    });

    if (blockInfo.children) {
      // Replaces the child nodes in the existing children holder, only
      // touching the range that actually changed (keeping unchanged
      // leading/trailing children untouched).
      replaceContentMinimal(
        tr,
        blockInfo.children.beforePos,
        Fragment.from(childNodes),
      );
    } else if (blockInfo.hasContent) {
      // A `blockContainer` with no children yet: its `blockGroup` is lazy
      // (`blockContent blockGroup?`), so create it around the child nodes and
      // insert it after the content node. (Layout blocks always have a children
      // holder, so no holder implies a `blockContainer`.)
      tr.insert(
        blockInfo.content.afterPos,
        createBlockGroup(pmSchema, childNodes),
      );
    }
  }
}

export function updateBlock<
  BSchema extends BlockSchema = any,
  I extends InlineContentSchema = any,
  S extends StyleSchema = any,
>(
  tr: Transform,
  blockToUpdate: BlockIdentifier,
  update: PartialBlock<BSchema, I, S>,
  replaceFromPos?: number,
  replaceToPos?: number,
): Block<BSchema, I, S> {
  const id =
    typeof blockToUpdate === "string" ? blockToUpdate : blockToUpdate.id;
  const posInfo = getNodeById(id, tr.doc);
  if (!posInfo) {
    throw new Error(`Block with ID ${id} not found`);
  }

  updateBlockTr(
    tr,
    posInfo.posBeforeNode,
    update,
    replaceFromPos,
    replaceToPos,
  );

  // `updateBlockTr` may have replaced the node, so re-resolve it at the same
  // position (an update never moves the block).
  const updatedNode = tr.doc.resolve(posInfo.posBeforeNode).nodeAfter;
  if (!updatedNode) {
    throw new Error(`Block with ID ${id} not found after update`);
  }

  return nodeToBlock(updatedNode, tr.doc);
}

type CellAnchor = { row: number; col: number; offset: number };

/**
 * Captures the cell anchor from the current selection.
 * @param tr - The transaction to capture the cell anchor from.
 *
 * @returns The cell anchor, or null if no cell is selected.
 */
export function captureCellAnchor(tr: Transform): CellAnchor | null {
  const sel = "selection" in tr ? tr.selection : null;
  if (!(sel instanceof TextSelection)) {
    return null;
  }

  const $head = tr.doc.resolve(sel.head);
  // Find enclosing cell and table
  let cellDepth = -1;
  let tableDepth = -1;
  for (let d = $head.depth; d >= 0; d--) {
    const name = $head.node(d).type.name;
    if (cellDepth < 0 && (name === "tableCell" || name === "tableHeader")) {
      cellDepth = d;
    }
    if (name === "table") {
      tableDepth = d;
      break;
    }
  }
  if (cellDepth < 0 || tableDepth < 0) {
    return null;
  }

  // Absolute positions (before the cell)
  const cellPos = $head.before(cellDepth);
  const tablePos = $head.before(tableDepth);
  const table = tr.doc.nodeAt(tablePos);
  if (!table || table.type.name !== "table") {
    return null;
  }

  // Visual grid position via TableMap (handles spans)
  const map = TableMap.get(table);
  const rel = cellPos - (tablePos + 1); // relative to inside table
  const idx = map.map.indexOf(rel);
  if (idx < 0) {
    return null;
  }

  const row = Math.floor(idx / map.width);
  const col = idx % map.width;

  // Caret offset relative to the start of paragraph text
  const paraPos = cellPos + 1; // pos BEFORE tableParagraph
  const textStart = paraPos + 1; // start of paragraph text
  const offset = Math.max(0, sel.head - textStart);

  return { row, col, offset };
}

function restoreCellAnchor(
  tr: Transform | Transaction,
  tablePos: number,
  a: CellAnchor,
): boolean {
  const table = tr.doc.nodeAt(tablePos);
  if (!table || table.type.name !== "table") {
    return false;
  }

  // 2) Clamp row/col to the table’s current grid
  const map = TableMap.get(table);
  const row = Math.max(0, Math.min(a.row, map.height - 1));
  const col = Math.max(0, Math.min(a.col, map.width - 1));

  // 3) Compute the absolute position of the target cell (pos BEFORE the cell)
  const cellIndex = row * map.width + col;
  const relCellPos = map.map[cellIndex]; // relative to (tablePos + 1)
  if (relCellPos == null) {
    return false;
  }
  const cellPos = tablePos + 1 + relCellPos;

  // 4) Place the caret inside the cell, clamping the text offset
  const textPos = cellPos + 1;
  const textNode = tr.doc.nodeAt(textPos);
  const textStart = textPos + 1;
  const max = textNode ? textNode.content.size : 0;
  const head = textStart + Math.max(0, Math.min(a.offset, max));

  if ("selection" in tr) {
    tr.setSelection(TextSelection.create(tr.doc, head));
  }
  return true;
}
