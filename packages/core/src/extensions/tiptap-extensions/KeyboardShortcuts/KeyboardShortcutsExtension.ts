import { type ChainedCommands, Extension } from "@tiptap/core";
import { GapCursor } from "prosemirror-gapcursor";
import { Fragment, type Node, type ResolvedPos } from "prosemirror-model";
import {
  NodeSelection,
  Plugin,
  Selection,
  TextSelection,
  Transaction,
} from "prosemirror-state";
import { cellAround, findTable, TableMap } from "prosemirror-tables";

import {
  mergeBlocksCommand,
  getMergeContent,
} from "../../../api/blockManipulation/commands/mergeBlocks/mergeBlocks.js";
import {
  liftItem,
  nestBlock,
  unnestBlock,
} from "../../../api/blockManipulation/commands/nestBlock/nestBlock.js";
import { fixLayoutBlocksById } from "../../../api/blockManipulation/layoutBlocks/fixLayoutBlock.js";
import { blockToNode } from "../../../api/nodeConversions/blockToNode.js";
import { nodeToBlock } from "../../../api/nodeConversions/nodeToBlock.js";
import { isLayoutNode } from "../../../schema/blocks/children.js";
import { splitBlockCommand } from "../../../api/blockManipulation/commands/splitBlock/splitBlock.js";
import { updateBlockCommand } from "../../../api/blockManipulation/commands/updateBlock/updateBlock.js";
import {
  type BlockInfo,
  ascendToInsertablePos,
  getInsertionPos,
  getAncestorLayoutBlocks,
  getFirstLeafBlock,
  getBlockInfoAt,
  getBlockInfoFromNode,
  getBlockInfoFromSelection,
  getBlockInfoNearPos,
  getLastDescendantBlockInfo,
  getNextBlockInfo,
  getParentBlockInfo,
  getPrevBlockInfo,
  blockEdgeSelection,
} from "../../../api/getBlockInfoFromPos.js";
import { BlockNoteEditor } from "../../../editor/BlockNoteEditor.js";
import { hasInputRule } from "../../../editor/inputRules.js";
import { FilePanelExtension } from "../../FilePanel/FilePanel.js";
import { FormattingToolbarExtension } from "../../FormattingToolbar/FormattingToolbar.js";
import { LiveAnnouncerExtension } from "../../LiveAnnouncer/LiveAnnouncer.js";
import { MultipleNodeSelection } from "../../SideMenu/MultipleNodeSelection.js";

// How deeply the block at `$pos` is nested, counting top-level blocks as level
// 1. Layout blocks (e.g. columns) aren't block containers, so a block inside
// them stays at the level it visually sits at.
function nestingLevel($pos: ResolvedPos) {
  let level = 0;
  for (let depth = $pos.depth; depth > 0; depth--) {
    if ($pos.node(depth).type.name === "blockContainer") {
      level++;
    }
  }
  return level;
}

function selectAdjacentBlockTableCell(
  tr: Transaction,
  table: NonNullable<ReturnType<typeof findTable>>,
  cellPos: number,
  direction: -1 | 1,
) {
  // Spans repeat the same offset in the grid. Their first occurrence gives
  // the traversal order and rows covered entirely by spans add no stops.
  const offsets = [...new Set(TableMap.get(table.node).map)];
  const index = offsets.indexOf(cellPos - table.start);
  if (index === -1) {
    return false;
  }

  for (
    let next = index + direction;
    next >= 0 && next < offsets.length;
    next += direction
  ) {
    const cellPos = table.start + offsets[next];
    const target = tr.doc.nodeAt(cellPos);
    if (target?.firstChild?.type.name !== "blockTableCellContent") {
      continue;
    }
    const selection = Selection.findFrom(tr.doc.resolve(cellPos + 2), 1);
    if (selection && selection.to < cellPos + target.nodeSize) {
      tr.setSelection(selection).scrollIntoView();
      return true;
    }
  }

  return false;
}

// Move a block across a layout block boundary, repair its former ancestors, and
// map the caret through any repairs that change the insertion position.
function moveBlockOutAndPlaceCaret(
  tr: Transaction,
  block: BlockInfo["block"],
  insertAt: number,
) {
  const layoutBlocksToFix = getAncestorLayoutBlocks(tr.doc, block.beforePos);
  tr.delete(block.beforePos, block.afterPos);
  const insertionPos = tr.mapping.map(insertAt);
  tr.insert(insertionPos, block.node);
  const stepsBeforeFix = tr.steps.length;
  fixLayoutBlocksById(tr, layoutBlocksToFix);
  tr.setSelection(
    TextSelection.near(
      tr.doc.resolve(tr.mapping.slice(stepsBeforeFix).map(insertionPos) + 1),
    ),
  );
}

// Delete a following block, retaining its children and any compatible text.
// A sole child also removes its child group instead of leaving an empty body.
function deleteBlockAndAppendContent(
  chain: ChainedCommands,
  current: Extract<BlockInfo, { hasContent: true }>,
  next: Extract<BlockInfo, { hasContent: true }>,
  remove: Pick<BlockInfo["block"], "beforePos" | "afterPos"> = next.block,
) {
  const content = getMergeContent(current, next);
  chain
    .insertContentAt(
      next.block.afterPos,
      next.children?.node.content || Fragment.empty,
    )
    .deleteRange({ from: remove.beforePos, to: remove.afterPos });
  if (content?.size) {
    chain.insertContentAt(current.contentEnd, content);
  }
  return chain.setTextSelection(current.contentEnd).scrollIntoView().run();
}

export const KeyboardShortcutsExtension = Extension.create<{
  editor: BlockNoteEditor<any, any, any>;
  tabBehavior: "prefer-navigate-ui" | "prefer-indent";
  selectAllBehavior: "block-first" | "document";
}>({
  priority: 50,

  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          handleDOMEvents: {
            beforeinput(view, event) {
              const window = view.dom.ownerDocument.defaultView;
              if (
                !window ||
                !view.editable ||
                !event.cancelable ||
                event.isComposing
              ) {
                return false;
              }

              // Some input methods delete without a Backspace keydown.
              // Route empty paragraphs through the keymap before native
              // deletion reaches the preceding block's text (#2035).
              let key: "Backspace" | "Enter";
              if (event.inputType === "deleteContentBackward") {
                const { selection } = view.state;
                if (
                  view.composing ||
                  !(selection instanceof TextSelection) ||
                  selection.$cursor?.parent.type.name !== "paragraph" ||
                  selection.$cursor.parent.content.size !== 0 ||
                  getBlockInfoFromSelection(view.state).children
                ) {
                  return false;
                }
                key = "Backspace";
              } else if (
                event.inputType === "insertText" &&
                event.data === "\n" &&
                /Android.*Chrome\//i.test(window.navigator.userAgent)
              ) {
                // Android IMEs can commit Enter as text without a keydown.
                // ProseMirror's DOM fallback skips it after a dispatched key.
                key = "Enter";
              } else {
                return false;
              }

              const keydown = new window.KeyboardEvent("keydown", {
                key,
                keyCode: key === "Backspace" ? 8 : 13,
              });
              if (
                !view.someProp("handleKeyDown", (handler) =>
                  handler(view, keydown),
                )
              ) {
                return false;
              }
              event.preventDefault();
              return true;
            },
          },
        },
      }),
    ];
  },

  // TODO: The shortcuts need a refactor. Do we want to use a command priority
  //  design as there is now, or clump the logic into a single function?
  addKeyboardShortcuts() {
    const bnEditor = this.options.editor;
    // The `keyboard` settings of the block that `node` holds, in `doc`.
    function keyboardOf(node: Node, doc: Node) {
      const block = nodeToBlock(node, doc);
      return bnEditor.schema.blockSpecs[block.type].implementation.keyboard(
        block,
      );
    }
    function canOutdentFrom(doc: Node) {
      return (parent: Node) => keyboardOf(parent, doc).childrenCanOutdent;
    }
    // Whether Enter leaves the block's children behind, as in a closed toggle.
    function splitsAfterChildren(doc: Node) {
      return (blockInfo: BlockInfo) => {
        const keyboard = keyboardOf(blockInfo.block.node, doc);
        return keyboard.enter === "split" && keyboard.splitKeepsChildren;
      };
    }
    // handleBackspace is partially adapted from https://github.com/ueberdosis/tiptap/blob/ed56337470efb4fd277128ab7ef792b37cfae992/packages/core/src/extensions/keymap.ts
    const handleBackspace = () =>
      // Undo a fresh conversion before deleting its selection (e.g. a divider).
      // Run outside the Tiptap chain: history dispatches its own transaction.
      (hasInputRule(this.editor.state) && bnEditor.undo()) ||
      this.editor.commands.first(({ chain, commands }) => [
        // Deletes the selection if it's not empty.
        () => commands.deleteSelection(),
        // Preserve input-rule undo for custom Tiptap extensions.
        () => commands.undoInputRule(),
        // Resets the block (`keyboard.resetsTo`, a paragraph by default) if the
        // selection is at the start of the block and the block isn't already
        // in that form.
        () =>
          commands.command(({ state }) => {
            const blockInfo = getBlockInfoFromSelection(state);
            if (!blockInfo.hasContent) {
              return false;
            }

            const selectionAtBlockStart =
              state.selection.from === blockInfo.contentStart;
            if (!selectionAtBlockStart) {
              return false;
            }

            const resetsTo = keyboardOf(
              blockInfo.block.node,
              state.doc,
            ).resetsTo;
            const content = blockInfo.content.node;
            const alreadyReset =
              content.type.name === resetsTo.type &&
              Object.entries(resetsTo.props ?? {}).every(
                ([prop, value]) => content.attrs[prop] === value,
              );
            if (alreadyReset) {
              return false;
            }

            return commands.command(
              updateBlockCommand(blockInfo.block.beforePos, resetsTo as any),
            );
          }),
        // Merges at the start of the block, into the preceding sibling
        // (or its deepest visible descendant) or parent. Both must have inline
        // content.
        () =>
          commands.command(({ state }) => {
            const blockInfo = getBlockInfoFromSelection(state);
            if (!blockInfo.hasContent) {
              return false;
            }
            const { block: blockContainer } = blockInfo;

            const prevSibling = getPrevBlockInfo(
              state.doc,
              blockInfo.block.beforePos,
            );
            // A preceding layout block takes the move branch below. Otherwise
            // the block merges into the block above (its last visible
            // descendant), or into its parent when it has no previous sibling;
            // mergeBlocksCommand decides whether their contents are
            // compatible.
            if (prevSibling && !prevSibling.hasContent) {
              return false;
            }

            const selectionAtBlockStart =
              state.selection.from === blockInfo.contentStart;
            const selectionEmpty = state.selection.empty;

            const posBetweenBlocks = blockContainer.beforePos;

            if (selectionAtBlockStart && selectionEmpty) {
              return chain()
                .command(
                  mergeBlocksCommand(
                    posBetweenBlocks,
                    splitsAfterChildren(state.doc),
                  ),
                )
                .scrollIntoView()
                .run();
            }

            return false;
          }),
        // Move into the preceding layout block's trailing slot, or out of the
        // current layout block when this is its first block.
        () =>
          commands.command(({ state, tr, dispatch }) => {
            const blockInfo = getBlockInfoFromSelection(state);
            if (
              !blockInfo.hasContent ||
              state.selection.from !== blockInfo.contentStart
            ) {
              return false;
            }

            const blockType = blockInfo.block.node.type;
            let target = getPrevBlockInfo(tr.doc, blockInfo.block.beforePos);
            let insertionPos: number | undefined;
            if (target) {
              if (target.hasContent) {
                return false;
              }
            } else {
              const $pos = tr.doc.resolve(blockInfo.block.beforePos);
              if (!isLayoutNode($pos.parent.type)) {
                return false;
              }
              const $layoutBlockPos = tr.doc.resolve($pos.before());
              // Between columns, move into the previous column. Outside a
              // layout block, move above the closest boundary that accepts us.
              const prevSibling = $layoutBlockPos.nodeBefore;
              if (
                isLayoutNode($layoutBlockPos.parent.type) &&
                prevSibling &&
                isLayoutNode(prevSibling.type)
              ) {
                target = getBlockInfoFromNode(
                  prevSibling,
                  $layoutBlockPos.pos - prevSibling.nodeSize,
                );
              } else {
                insertionPos = ascendToInsertablePos(
                  tr.doc,
                  $layoutBlockPos.pos,
                  blockType,
                );
              }
            }
            if (target) {
              insertionPos = getInsertionPos(
                tr.doc,
                target,
                "last-child",
                blockType,
              )?.pos;
            }
            if (insertionPos === undefined) {
              return false;
            }
            if (dispatch) {
              moveBlockOutAndPlaceCaret(tr, blockInfo.block, insertionPos);
            }
            return true;
          }),
        // Removes an empty inline block when merging is impossible. Its
        // children take its place; the cursor moves to the preceding block.
        () =>
          commands.command(({ state, tr, dispatch }) => {
            const blockInfo = getBlockInfoFromSelection(state);
            if (
              !blockInfo.hasContent ||
              !state.selection.empty ||
              blockInfo.contentKind !== "inline" ||
              !blockInfo.isContentEmpty
            ) {
              return false;
            }
            const prevBlockInfo = getPrevBlockInfo(
              state.doc,
              blockInfo.block.beforePos,
            );
            const parent = !prevBlockInfo
              ? getParentBlockInfo(state.doc, blockInfo.block.beforePos)
              : undefined;
            const target = prevBlockInfo
              ? getLastDescendantBlockInfo(
                  prevBlockInfo,
                  splitsAfterChildren(state.doc),
                )
              : parent;
            if (!target?.hasContent) {
              return false;
            }
            if (dispatch) {
              if (
                parent?.children?.node.childCount === 1 &&
                !blockInfo.children
              ) {
                tr.delete(parent.children.beforePos, parent.children.afterPos);
              } else {
                tr.replaceWith(
                  blockInfo.block.beforePos,
                  blockInfo.block.afterPos,
                  blockInfo.children?.node.content ?? Fragment.empty,
                );
              }
              tr.setSelection(
                target.contentKind === "none"
                  ? NodeSelection.create(tr.doc, target.content.beforePos)
                  : TextSelection.near(tr.doc.resolve(target.contentEnd), -1),
              );
              tr.scrollIntoView();
            }
            return true;
          }),
        // Deletes previous block if it contains no content and isn't a table,
        // when the selection is empty and at the start of the block. Moves the
        // current block into the deleted block's place.
        () =>
          commands.command(({ state, tr, dispatch }) => {
            const blockInfo = getBlockInfoFromSelection(state);

            if (!blockInfo.hasContent) {
              return false;
            }

            const selectionAtBlockStart =
              state.selection.from === blockInfo.contentStart;
            const selectionEmpty = state.selection.empty;

            const prevBlockInfo = getPrevBlockInfo(
              state.doc,
              blockInfo.block.beforePos,
            );

            if (prevBlockInfo && selectionAtBlockStart && selectionEmpty) {
              // An emptied layout block has no content to merge with, so the
              // guard below rejects it — the merge branch above only fires
              // for a previous block with content of its own.
              const bottomBlock = getLastDescendantBlockInfo(
                prevBlockInfo,
                splitsAfterChildren(state.doc),
              );

              if (!bottomBlock.hasContent) {
                return false;
              }

              const prevBlockNotTableAndNoContent =
                // Replacing it would delete its hidden children.
                !bottomBlock.children &&
                (bottomBlock.contentKind === "none" ||
                  (bottomBlock.contentKind === "inline" &&
                    bottomBlock.isContentEmpty));

              if (prevBlockNotTableAndNoContent) {
                if (dispatch) {
                  tr.delete(
                    blockInfo.block.beforePos,
                    blockInfo.block.afterPos,
                  );
                  tr.replaceWith(
                    bottomBlock.block.beforePos,
                    bottomBlock.block.afterPos,
                    blockInfo.block.node,
                  );
                  tr.setSelection(
                    TextSelection.near(
                      tr.doc.resolve(bottomBlock.block.beforePos + 2),
                    ),
                  );
                  tr.scrollIntoView();
                }
                return true;
              }
            }

            return false;
          }),
        // If no merge/deletion is possible (for example beside a table or
        // under an image), unindent instead of trapping the cursor or losing text.
        () =>
          commands.command(({ state, tr }) => {
            const blockInfo = getBlockInfoFromSelection(state);
            if (
              !blockInfo.hasContent ||
              !state.selection.empty ||
              state.selection.from !== blockInfo.contentStart
            ) {
              return false;
            }
            return liftItem(
              tr,
              tr.doc.type.schema.nodes["blockContainer"],
              tr.doc.type.schema.nodes["blockGroup"],
              canOutdentFrom(tr.doc),
            );
          }),
      ]);

    const handleDelete = () =>
      this.editor.commands.first(({ chain, commands }) => [
        // Deletes the selection if it's not empty.
        () => commands.deleteSelection(),
        // Deletes the first child block and un-nests its children, if the
        // selection is empty and at the end of the current block. If both the
        // parent and child blocks have inline content, the child block's
        // content is appended to the parent's. The child block's own children
        // are unindented before it's deleted.
        () =>
          commands.command(({ state }) => {
            const blockInfo = getBlockInfoFromSelection(state);
            if (
              !blockInfo.hasContent ||
              !blockInfo.children ||
              splitsAfterChildren(state.doc)(blockInfo)
            ) {
              return false;
            }
            const { children } = blockInfo;

            // A block can have an empty children node (the `childContainer`
            // group), but then there is no first child to pull anything out
            // of.
            if (children.node.childCount === 0) {
              return false;
            }

            const selectionAtBlockEnd =
              state.selection.from === blockInfo.contentEnd;
            const selectionEmpty = state.selection.empty;

            const firstChildBlockInfo = getBlockInfoAt(
              state.doc,
              children.childrenStart,
            );
            if (!firstChildBlockInfo.hasContent) {
              return false;
            }

            if (selectionAtBlockEnd && selectionEmpty) {
              return deleteBlockAndAppendContent(
                chain(),
                blockInfo,
                firstChildBlockInfo,
                children.node.childCount === 1
                  ? children
                  : firstChildBlockInfo.block,
              );
            }

            return false;
          }),
        // Merges block with the next one (at the same nesting level or lower),
        // if one exists, the block has no children, and the selection is at the
        // end of the block.
        () =>
          commands.command(({ state }) => {
            const blockInfo = getBlockInfoFromSelection(state);
            if (!blockInfo.hasContent) {
              return false;
            }
            const { block: blockContainer } = blockInfo;

            const nextBlockInfo = getNextBlockInfo(
              state.doc,
              blockInfo.block.beforePos,
            );
            if (!nextBlockInfo || !nextBlockInfo.hasContent) {
              return false;
            }

            const selectionAtBlockEnd =
              state.selection.from === blockInfo.contentEnd;
            const selectionEmpty = state.selection.empty;

            const posBetweenBlocks = blockContainer.afterPos;

            if (selectionAtBlockEnd && selectionEmpty) {
              return chain()
                .command(
                  mergeBlocksCommand(
                    posBetweenBlocks,
                    splitsAfterChildren(state.doc),
                  ),
                )
                .scrollIntoView()
                .run();
            }

            return false;
          }),
        // Pull the next leaf across a layout block boundary. It may be inside
        // the next sibling layout block, or follow the layout blocks we're leaving.
        () =>
          commands.command(({ state, tr, dispatch }) => {
            const blockInfo = getBlockInfoFromSelection(state);
            if (
              !blockInfo.hasContent ||
              state.selection.from !== blockInfo.contentEnd
            ) {
              return false;
            }

            let $boundary = tr.doc.resolve(blockInfo.block.afterPos);
            while (
              !$boundary.nodeAfter &&
              $boundary.depth > 0 &&
              isLayoutNode($boundary.parent.type)
            ) {
              $boundary = tr.doc.resolve($boundary.after());
            }
            const nextNode = $boundary.nodeAfter;
            if (!nextNode) {
              return false;
            }

            const crossedBoundary = $boundary.pos !== blockInfo.block.afterPos;
            if (!crossedBoundary && !isLayoutNode(nextNode.type)) {
              return false;
            }
            const target = getFirstLeafBlock(
              getBlockInfoFromNode(nextNode, $boundary.pos),
            );
            if (!target) {
              return false;
            }

            if (dispatch) {
              moveBlockOutAndPlaceCaret(
                tr,
                target.block,
                blockInfo.block.afterPos,
              );
            }
            return true;
          }),
        // Deletes the next block at either the same or lower nesting level, if
        // the selection is empty and at the end of the block. If both the
        // current and next blocks have inline content, the next block's
        // content is appended to the current block's. The next block's own
        // children are unindented before it's deleted.
        () =>
          commands.command(({ state }) => {
            const blockInfo = getBlockInfoFromSelection(state);
            if (!blockInfo.hasContent) {
              return false;
            }

            const selectionAtBlockEnd =
              state.selection.from === blockInfo.contentEnd;
            const selectionEmpty = state.selection.empty;

            if (selectionAtBlockEnd && selectionEmpty) {
              let nextBlockInfo: BlockInfo | undefined;
              let ancestor: BlockInfo | undefined = blockInfo;
              while (ancestor) {
                nextBlockInfo = getNextBlockInfo(
                  state.doc,
                  ancestor.block.beforePos,
                );
                if (nextBlockInfo) {
                  break;
                }
                ancestor = getParentBlockInfo(
                  state.doc,
                  ancestor.block.beforePos,
                );
              }
              if (!nextBlockInfo || !nextBlockInfo.hasContent) {
                return false;
              }

              return deleteBlockAndAppendContent(
                chain(),
                blockInfo,
                nextBlockInfo,
                nextBlockInfo.block,
              );
            }

            return false;
          }),
        // Deletes the current block if it's an empty block with inline content,
        // and moves the selection to the next block.
        () =>
          commands.command(({ state }) => {
            const blockInfo = getBlockInfoFromSelection(state);
            if (!blockInfo.hasContent) {
              return false;
            }

            const blockEmpty =
              blockInfo.isContentEmpty && blockInfo.contentKind === "inline";

            if (blockEmpty) {
              const nextBlockInfo = getNextBlockInfo(
                state.doc,
                blockInfo.block.beforePos,
              );
              if (!nextBlockInfo || !nextBlockInfo.hasContent) {
                return false;
              }

              const chainedCommands = chain();

              chainedCommands.command(({ tr }) => {
                tr.setSelection(
                  blockEdgeSelection(tr.doc, nextBlockInfo, "start"),
                );
                return true;
              });

              return chainedCommands
                .deleteRange({
                  from: blockInfo.block.beforePos,
                  to: blockInfo.block.afterPos,
                })
                .scrollIntoView()
                .run();
            }

            return false;
          }),
        // Deletes next block if it contains no content and isn't a table,
        // when the selection is empty and at the end of the block. Moves the
        // current block into the deleted block's place.
        () =>
          commands.command(({ state }) => {
            const blockInfo = getBlockInfoFromSelection(state);

            if (!blockInfo.hasContent) {
              return false;
            }

            const selectionAtBlockEnd =
              state.selection.from === blockInfo.contentEnd;
            const selectionEmpty = state.selection.empty;

            const nextBlockInfo = getNextBlockInfo(
              state.doc,
              blockInfo.block.beforePos,
            );
            if (!nextBlockInfo) {
              return false;
            }
            if (!nextBlockInfo.hasContent) {
              return false;
            }

            if (nextBlockInfo && selectionAtBlockEnd && selectionEmpty) {
              const nextBlockNotTableAndNoContent =
                nextBlockInfo.contentKind === "none" ||
                (nextBlockInfo.contentKind === "inline" &&
                  nextBlockInfo.isContentEmpty);

              if (nextBlockNotTableAndNoContent) {
                return chain()
                  .deleteRange({
                    from: nextBlockInfo.block.beforePos,
                    to: nextBlockInfo.block.afterPos,
                  })
                  .insertContentAt(
                    blockInfo.block.afterPos,
                    nextBlockInfo.children?.node.content ?? null,
                  )
                  .run();
              }
            }

            return false;
          }),
      ]);

    const handleEnter = (withShift = false) => {
      return this.editor.commands.first(({ commands, tr }) => [
        // A gap is between blocks, not inside the nearest empty block. Arrow
        // navigation can place it just inside a blockContainer, before its
        // content node; insert outside that wrapper without moving its children.
        () =>
          commands.command(({ state, tr, dispatch }) => {
            if (!(state.selection instanceof GapCursor)) {
              return false;
            }
            let $pos = state.selection.$from;
            if ($pos.parent.type.name === "blockContainer") {
              if ($pos.parentOffset === 0) {
                $pos = state.doc.resolve($pos.before());
              } else if ($pos.parentOffset === $pos.parent.content.size) {
                $pos = state.doc.resolve($pos.after());
              }
            }
            const blockType = state.schema.nodes["blockContainer"];
            const index = $pos.index();
            if (!$pos.parent.canReplaceWith(index, index, blockType)) {
              return false;
            }
            if (dispatch) {
              const block = blockToNode({ type: "paragraph" }, state.schema);
              tr.insert($pos.pos, block)
                .setSelection(TextSelection.create(tr.doc, $pos.pos + 2))
                .scrollIntoView();
            }
            return true;
          }),
        // Resets an empty block (`keyboard.resetsTo`) if it resets on Enter
        // (`keyboard.emptyEnterResets`), e.g. an empty list item turns into a
        // paragraph. Its children stay.
        () =>
          commands.command(({ state }) => {
            const blockInfo = getBlockInfoFromSelection(state);
            if (
              !blockInfo.hasContent ||
              !state.selection.empty ||
              !blockInfo.isContentEmpty
            ) {
              return false;
            }
            const keyboard = keyboardOf(blockInfo.block.node, state.doc);
            if (!keyboard.emptyEnterResets) {
              return false;
            }
            return commands.command(
              updateBlockCommand(
                blockInfo.block.beforePos,
                keyboard.resetsTo as any,
              ),
            );
          }),
        // Removes a level of nesting if the block is empty & indented, while the selection is also empty & at the start
        // of the block.
        () =>
          commands.command(({ state, tr }) => {
            const blockInfo = getBlockInfoFromSelection(state);
            if (!blockInfo.hasContent) {
              return false;
            }
            const { block: blockContainer } = blockInfo;

            const { depth } = state.doc.resolve(blockContainer.beforePos);

            const selectionAtBlockStart =
              state.selection.$anchor.parentOffset === 0;
            const selectionEmpty =
              state.selection.anchor === state.selection.head;
            const blockEmpty = blockInfo.isContentEmpty;
            const blockIndented = depth > 1;

            if (
              selectionAtBlockStart &&
              selectionEmpty &&
              blockEmpty &&
              blockIndented
            ) {
              // Only outdents where the parent says so
              // (`keyboard.emptyChildEnter: "outdent"`); otherwise the block
              // leaves at the end, or a new child is added, further down.
              const parent = getParentBlockInfo(
                state.doc,
                blockContainer.beforePos,
              );
              if (
                parent &&
                keyboardOf(parent.block.node, state.doc).emptyChildEnter !==
                  "outdent"
              ) {
                return false;
              }
              return liftItem(
                tr,
                tr.doc.type.schema.nodes["blockContainer"],
                tr.doc.type.schema.nodes["blockGroup"],
                canOutdentFrom(tr.doc),
              );
            }

            return false;
          }),
        // Creates a hard break if the block is configured to do so
        // (`keyboard.enter` / `keyboard.shiftEnter`).
        () =>
          commands.command(({ state }) => {
            const blockInfo = getBlockInfoFromSelection(state);

            const blockSpec =
              this.options.editor.schema.blockSpecs[blockInfo.blockNoteType];

            const keyboard = keyboardOf(blockInfo.block.node, state.doc);

            if (
              // Enter as a line break makes Shift-Enter one too.
              keyboard.enter === "line-break" ||
              (withShift && keyboard.shiftEnter === "line-break")
            ) {
              // "plain" blocks (e.g. code/math/diagram source) hold text only
              // (their content is `text*`), which can't contain a `hardBreak`
              // node - inserting one would split the block into a new one.
              // They represent line breaks as literal newline characters.
              if (blockSpec?.config?.content === "plain") {
                tr.insertText("\n", tr.selection.head);
                return true;
              }

              const marks =
                tr.storedMarks ||
                tr.selection.$head
                  .marks()
                  .filter((m) =>
                    this.editor.extensionManager.splittableMarks.includes(
                      m.type.name,
                    ),
                  );

              tr.insert(
                tr.selection.head,
                tr.doc.type.schema.nodes.hardBreak.create(),
              ).ensureMarks(marks);
              return true;
            }

            return false;
          }),
        // If the block is empty and the last child of a block whose empty
        // children exit at the end (`keyboard.emptyChildEnter:
        // "exit-at-end"`, the default for layout blocks), moves the block out
        // (double Enter exits the layout block). The block lands at the nearest enclosing position that
        // accepts it. E.g. out of a column it skips the columnList, which
        // holds only columns, and lands below it. Without this, Enter only
        // ever creates new blocks within the layout block, so the cursor could
        // never leave a trailing layout block. Shift+Enter still adds spacing
        // inside a layout block. The first block of a body stays put: it is
        // where the body begins, not a way out of it.
        () =>
          commands.command(({ state, tr, dispatch }) => {
            const blockInfo = getBlockInfoFromSelection(state);
            if (!blockInfo.hasContent) {
              return false;
            }

            const selectionEmpty =
              state.selection.anchor === state.selection.head;
            const blockEmpty = blockInfo.isContentEmpty;
            if (!selectionEmpty || !blockEmpty) {
              return false;
            }

            const $pos = tr.doc.resolve(blockInfo.block.beforePos);
            // Only fires on the layout block's last child.
            if (tr.doc.resolve(blockInfo.block.afterPos).nodeAfter !== null) {
              return false;
            }

            const owner = getParentBlockInfo(tr.doc, blockInfo.block.beforePos);
            if (!owner) {
              return false;
            }
            if (
              keyboardOf(owner.block.node, tr.doc).emptyChildEnter !==
              "exit-at-end"
            ) {
              return false;
            }
            // The first block of a body stays put: it is where the body
            // begins, not a way out of it. (A layout block's own first child has
            // no such role, so it may still leave.)
            if ($pos.index() === 0 && owner.hasContent) {
              return false;
            }

            const ownerAfterPos = ascendToInsertablePos(
              tr.doc,
              owner.block.afterPos,
              state.schema.nodes["blockContainer"],
              "after",
            );
            if (ownerAfterPos === undefined) {
              return false;
            }

            if (dispatch) {
              moveBlockOutAndPlaceCaret(tr, blockInfo.block, ownerAfterPos);
              tr.scrollIntoView();
            }

            return true;
          }),
        // Creates a new block and moves the selection to it if the current one is empty, while the selection is also
        // empty & at the start of the block.
        () =>
          commands.command(({ state, dispatch, tr }) => {
            const blockInfo = getBlockInfoFromSelection(state);
            if (!blockInfo.hasContent) {
              return false;
            }
            const { block: blockContainer } = blockInfo;

            const selectionAtBlockStart =
              state.selection.$anchor.parentOffset === 0;
            const selectionEmpty =
              state.selection.anchor === state.selection.head;
            const blockEmpty = blockInfo.isContentEmpty;

            if (
              selectionAtBlockStart &&
              selectionEmpty &&
              blockEmpty &&
              keyboardOf(blockInfo.block.node, state.doc).enter !==
                "into-children"
            ) {
              const newBlockInsertionPos = blockContainer.afterPos;
              const newBlockContentPos = newBlockInsertionPos + 2;

              if (dispatch) {
                // Creates a new block with the children of the current block,
                // if it has any.
                const newBlock = state.schema.nodes[
                  "blockContainer"
                ].createAndFill(
                  undefined,
                  [
                    state.schema.nodes["paragraph"].createAndFill() ||
                      undefined,
                    blockInfo.children?.node,
                  ].filter((node) => node !== undefined),
                )!;

                // Inserts the new block and moves the selection to it.
                tr.insert(newBlockInsertionPos, newBlock)
                  .setSelection(
                    new TextSelection(tr.doc.resolve(newBlockContentPos)),
                  )
                  .scrollIntoView();

                // Deletes old block's children, as they have been moved to
                // the new one.
                if (blockInfo.children) {
                  tr.delete(
                    blockInfo.children.beforePos,
                    blockInfo.children.afterPos,
                  );
                }
              }

              return true;
            }

            return false;
          }),
        // Enter at the start of non-empty content inserts an empty block above
        // it: the same type when the block's splits keep their type (lists),
        // a paragraph otherwise, with default props. The block itself, with
        // its id, props (e.g. a checklist item's checked state) and children,
        // stays where it is (#550).
        () =>
          commands.command(({ state, tr, dispatch }) => {
            const blockInfo = getBlockInfoFromSelection(state);
            if (
              !blockInfo.hasContent ||
              blockInfo.contentKind === "table" ||
              !state.selection.empty ||
              blockInfo.isContentEmpty ||
              state.selection.from !== blockInfo.contentStart
            ) {
              return false;
            }

            if (dispatch) {
              const contentType = keyboardOf(blockInfo.block.node, state.doc)
                .splitKeepsType
                ? blockInfo.content.node.type
                : state.schema.nodes["paragraph"];
              const newBlock = state.schema.nodes["blockContainer"].create(
                undefined,
                contentType.create(),
              );
              tr.insert(blockInfo.block.beforePos, newBlock).scrollIntoView();
            }

            return true;
          }),
        // Enter in the content of a block whose Enter goes into its children
        // (`keyboard.enter: "into-children"`, e.g. an open toggle) starts its
        // children rather than splitting the block in two: whatever follows
        // the cursor becomes the first child, and the existing children stay
        // where they are.
        () =>
          commands.command(({ state, tr, dispatch }) => {
            const blockInfo = getBlockInfoFromSelection(state);
            if (!blockInfo.hasContent) {
              return false;
            }

            if (
              keyboardOf(blockInfo.block.node, state.doc).enter !==
              "into-children"
            ) {
              return false;
            }
            if (!state.selection.empty) {
              return false;
            }
            if (
              state.selection.from < blockInfo.contentStart ||
              state.selection.from > blockInfo.contentEnd
            ) {
              return false;
            }

            if (dispatch) {
              // Everything after the cursor moves into the new block, so
              // splitting the title mid-way puts its tail at the top of the
              // body instead of handing the body to a new sibling.
              const tail = blockInfo.content.node.cut(
                state.selection.from - blockInfo.contentStart,
              );
              const newBlock = state.schema.nodes["blockContainer"].create(
                undefined,
                state.schema.nodes["paragraph"].create(undefined, tail.content),
              );

              tr.delete(state.selection.from, blockInfo.contentEnd);

              const body = getBlockInfoAt(
                tr.doc,
                blockInfo.block.beforePos,
              ).children;
              // Without a body yet, one is created around the new block.
              const insertPos = body
                ? body.childrenStart
                : tr.mapping.map(blockInfo.content.afterPos);
              tr.insert(
                insertPos,
                body
                  ? newBlock
                  : state.schema.nodes["blockGroup"].create(
                      undefined,
                      newBlock,
                    ),
              )
                .setSelection(
                  new TextSelection(tr.doc.resolve(insertPos + (body ? 2 : 3))),
                )
                .scrollIntoView();
            }

            return true;
          }),
        // Splits the current block, moving content inside that's after the cursor to a new text block below. Also
        // deletes the selection beforehand, if it's not empty.
        () =>
          commands.command(({ state, chain }) => {
            const blockInfo = getBlockInfoFromSelection(state);
            if (!blockInfo.hasContent) {
              return false;
            }

            const selectionAtBlockStart =
              state.selection.$anchor.parentOffset === 0;
            const blockEmpty = blockInfo.isContentEmpty;

            if (!blockEmpty) {
              const keyboard = keyboardOf(blockInfo.block.node, state.doc);
              const keepType = selectionAtBlockStart || keyboard.splitKeepsType;
              chain()
                .deleteSelection()
                .command(
                  splitBlockCommand(
                    state.selection.from,
                    keepType,
                    selectionAtBlockStart,
                    keyboard.splitKeepsChildren,
                  ),
                )
                .scrollIntoView()
                .run();

              return true;
            }

            return false;
          }),
      ]);
    };

    const { editor, tabBehavior } = this.options;
    function indentSelection(shift: boolean) {
      const previousDoc = editor.prosemirrorState.doc;
      const moved = shift ? unnestBlock(editor) : nestBlock(editor);
      const state = editor.prosemirrorState;
      // Commands can return true even when onBeforeChange rejects the change.
      if (moved && state.doc !== previousDoc) {
        // The indent is only visible, so tell screen readers about it too
        // (#2812).
        const { block_nesting } = editor.dictionary;
        // Whole-block selections start outside the block's own container.
        const { block } = getBlockInfoNearPos(state, state.selection.from);
        const level = nestingLevel(state.doc.resolve(block.beforePos + 1));
        editor
          .getExtension(LiveAnnouncerExtension)
          ?.announce(
            shift
              ? block_nesting.outdented(level)
              : block_nesting.indented(level),
          );
      }
      return moved;
    }

    function handleTab(shift: boolean) {
      if (
        tabBehavior !== "prefer-indent" &&
        (editor.getExtension(FormattingToolbarExtension)?.store.state ||
          editor.getExtension(FilePanelExtension)?.store.state !== undefined)
      ) {
        // Let the browser navigate into and out of an open toolbar.
        return false;
      }
      const state = editor.prosemirrorState;
      const { selection } = state;
      const cell = cellAround(selection.$head);
      const table = cell && findTable(cell);
      if (cell && table?.node.type.name === "blockTable") {
        // Indent a single list item. Ranges across blocks still navigate the
        // grid, since the nesting commands can move non-list blocks in a range.
        if (
          selection instanceof NodeSelection ||
          (selection instanceof TextSelection &&
            selection.$from.sameParent(selection.$to))
        ) {
          const block = getBlockInfoNearPos(state, selection.from);
          if (
            block.hasContent &&
            editor.schema.blockSpecs[block.blockNoteType].implementation.meta
              .listItem &&
            indentSelection(shift)
          ) {
            return true;
          }
        }
        return editor.transact((tr) =>
          selectAdjacentBlockTableCell(tr, table, cell.pos, shift ? -1 : 1),
        );
      }
      return indentSelection(shift);
    }

    return {
      Backspace: handleBackspace,
      // iOS autocapitalization can set Shift on the first Delete after Return.
      // Unlike Shift-Enter, this must run the same command, not a shifted variant.
      "Shift-Backspace": handleBackspace,
      Delete: handleDelete,
      Enter: () => handleEnter(),
      "Shift-Enter": () => handleEnter(true),
      Tab: () => handleTab(false),
      "Shift-Tab": () => handleTab(true),
      "Shift-Mod-ArrowUp": () => {
        this.options.editor.moveBlocksUp();
        return true;
      },
      "Shift-Mod-ArrowDown": () => {
        this.options.editor.moveBlocksDown();
        return true;
      },
      "Mod-z": () => this.options.editor.undo(),
      "Mod-y": () => this.options.editor.redo(),
      "Shift-Mod-z": () => this.options.editor.redo(),
      "Mod-a": () => {
        const view = this.editor.view;
        const { doc, selection, tr } = view.state;

        // By default, the first `Mod-a` selects the current block's content,
        // and any subsequent `Mod-a` expands the selection to the whole
        // document. Keep the selection inside the root block group rather than
        // using an `AllSelection`, whose endpoints sit outside the blocks.
        const wholeDocSelection = MultipleNodeSelection.create(
          doc,
          1,
          doc.content.size - 1,
        );

        if (this.options.selectAllBehavior === "document") {
          view.dispatch(tr.setSelection(wholeDocSelection));
          return true;
        }

        // Selection covering just the current block's content. `between` snaps
        // to the nearest inline positions inside the block, so it also handles
        // blocks whose content isn't directly inline - e.g. table blocks, where
        // it spans from the first cell to the last. Blocks without any inline
        // content (e.g. images) are ignored, as `between` would then spill
        // outside the block, and select-all falls through to the whole document.
        let blockSelection: Selection | undefined;
        const blockInfo = getBlockInfoFromSelection(view.state);
        if (blockInfo.hasContent) {
          const contentFrom = blockInfo.contentStart;
          const contentTo = blockInfo.contentEnd;
          const candidate = TextSelection.between(
            doc.resolve(contentFrom),
            doc.resolve(contentTo),
          );

          if (
            !candidate.empty &&
            candidate.from >= contentFrom &&
            candidate.to <= contentTo
          ) {
            blockSelection = candidate;
          }
        }

        // Expands to the whole document when there's no selectable block content
        // to select first, when the selection already extends beyond the current
        // block, or when the current block's content is already fully selected.
        const selectWholeDoc =
          !blockSelection ||
          selection.from < blockSelection.from ||
          selection.to > blockSelection.to ||
          (selection.from === blockSelection.from &&
            selection.to === blockSelection.to);

        if (blockSelection && !selectWholeDoc) {
          tr.setSelection(blockSelection).scrollIntoView();
        } else {
          tr.setSelection(wholeDocSelection);
        }

        view.dispatch(tr);

        return true;
      },
    };
  },
});
