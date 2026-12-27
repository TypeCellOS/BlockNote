import { Fragment } from "prosemirror-model";
import {
  EditorState,
  Selection,
  TextSelection,
  Transaction,
} from "prosemirror-state";

import {
  type BlockInfo,
  getBlockInfoAt,
  getLastDescendantBlockInfo,
  getParentBlockInfo,
  getPrevBlockInfo,
} from "../../../getBlockInfoFromPos.js";

type ContentBlockInfo = Extract<BlockInfo, { hasContent: true }>;

/**
 * Returns the content to append, or undefined when the blocks cannot merge.
 * Only inline content merges, into inline content: a block with plain-text
 * content (e.g. a code block) never takes merged text.
 */
export function getMergeContent(
  current: ContentBlockInfo,
  next: ContentBlockInfo,
): Fragment | undefined {
  return current.contentKind === "inline" && next.contentKind === "inline"
    ? next.content.node.content
    : undefined;
}

/**
 * Appends a block's content to an earlier block that has children. The block's
 * own children take its place.
 */
function mergeIntoBlock(
  state: EditorState,
  dispatch: ((tr: Transaction) => void) | undefined,
  target: ContentBlockInfo,
  source: ContentBlockInfo,
): boolean {
  if (!target.children) {
    return false;
  }
  const content = getMergeContent(target, source);
  if (
    content === undefined ||
    (content.size > 0 &&
      !target.content.node.type.validContent(
        target.content.node.content.append(content),
      ))
  ) {
    return false;
  }

  if (dispatch) {
    const tr = state.tr;
    if (
      target.children.childrenStart === source.block.beforePos &&
      target.children.node.childCount === 1 &&
      !source.children
    ) {
      tr.delete(target.children.beforePos, target.children.afterPos);
    } else {
      tr.replaceWith(
        source.block.beforePos,
        source.block.afterPos,
        source.children?.node.content ?? Fragment.empty,
      );
    }
    const cursorPos = target.contentEnd;
    if (content.size > 0) {
      tr.insert(cursorPos, content);
    }
    tr.setSelection(Selection.near(tr.doc.resolve(cursorPos), -1));
    dispatch(tr.scrollIntoView());
  }
  return true;
}

/**
 * Merges the block starting at `posBetweenBlocks` into the block visually
 * above it, by deleting the boundary between the two.
 *
 * @param posBetweenBlocks The position of the boundary between the two blocks:
 * the position just before the outer node of the block being merged upwards,
 * i.e. its `BlockInfo`'s `block.beforePos`. The block above is found by walking
 * back from there: the previous sibling's deepest visible descendant, or the
 * parent when the block is its first child.
 * @param childrenHidden Whether a block's children are hidden.
 * @returns A tiptap command that returns `false` (leaving the doc untouched)
 * when the two blocks can't merge: no compatible text block above. The block
 * above may be empty. With the same type and props, the block moves up into
 * its place. Otherwise the text takes the empty block's type and props (and
 * id), as in Notion.
 */
export const mergeBlocksCommand =
  (
    posBetweenBlocks: number,
    childrenHidden?: (blockInfo: BlockInfo) => boolean,
  ) =>
  ({
    state,
    dispatch,
  }: {
    state: EditorState;
    dispatch: ((tr: Transaction) => void) | undefined;
  }) => {
    const nextBlockInfo = getBlockInfoAt(state.doc, posBetweenBlocks);
    if (!nextBlockInfo.hasContent) {
      return false;
    }

    const prevSibling = getPrevBlockInfo(
      state.doc,
      nextBlockInfo.block.beforePos,
    );
    if (!prevSibling) {
      const parent = getParentBlockInfo(
        state.doc,
        nextBlockInfo.block.beforePos,
      );
      if (!parent?.hasContent) {
        return false;
      }
      return mergeIntoBlock(state, dispatch, parent, nextBlockInfo);
    }

    // The block we merge into is the last visible descendant of the previous
    // block: that's the block directly above the boundary.
    const prevBlockInfo = getLastDescendantBlockInfo(
      prevSibling,
      childrenHidden,
    );
    if (!prevBlockInfo.hasContent) {
      return false;
    }
    if (getMergeContent(prevBlockInfo, nextBlockInfo) === undefined) {
      return false;
    }

    // Children left below it are hidden, and deleting the boundary between the
    // two blocks would delete them.
    if (prevBlockInfo.children) {
      return mergeIntoBlock(state, dispatch, prevBlockInfo, nextBlockInfo);
    }

    // An empty block above with the same type and props adds nothing: the
    // block moves up into its place, keeping its id and children (#550).
    if (
      prevBlockInfo.isContentEmpty &&
      prevBlockInfo.content.node.sameMarkup(nextBlockInfo.content.node)
    ) {
      if (dispatch) {
        const tr = state.tr
          .delete(nextBlockInfo.block.beforePos, nextBlockInfo.block.afterPos)
          .replaceWith(
            prevBlockInfo.block.beforePos,
            prevBlockInfo.block.afterPos,
            nextBlockInfo.block.node,
          );
        tr.setSelection(
          TextSelection.create(tr.doc, prevBlockInfo.contentStart),
        );
        dispatch(tr.scrollIntoView());
      }
      return true;
    }

    // Lift children before removing their parent. `state.tr` here is not a
    // fresh transaction: tiptap's chainable state (`createChainableState`)
    // returns the one transaction the command runs in from every `tr` read,
    // so this lift and the delete below are dispatched together. The "Second
    // block has children" test in mergeBlocks.test.ts pins that the lifted
    // children survive the merge.
    if (dispatch && nextBlockInfo.children) {
      const childBlocksRange = state.doc
        .resolve(nextBlockInfo.children.childrenStart)
        .blockRange(state.doc.resolve(nextBlockInfo.children.childrenEnd));

      // A block's children always sit at the same depth in the same parent, so
      // they form a block range. No range means the doc is malformed, which is
      // a bug rather than a case to merge around.
      if (!childBlocksRange) {
        throw new Error(
          "Children of a block are expected to form a block range",
        );
      }

      state.tr.lift(
        childBlocksRange,
        state.doc.resolve(nextBlockInfo.block.beforePos).depth,
      );
    }

    // Deletes the boundary between the two blocks. Can be thought of as
    // removing the closing tags of the first block and the opening tags of the
    // second one to stitch them together.
    if (dispatch) {
      dispatch(
        state.tr.delete(prevBlockInfo.contentEnd, nextBlockInfo.contentStart),
      );
    }

    return true;
  };
