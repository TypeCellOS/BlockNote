import { GapCursor } from "prosemirror-gapcursor";
import { TextSelection } from "prosemirror-state";

import type { BlockNoteEditor } from "../../editor/BlockNoteEditor.js";
import {
  createExtension,
  createStore,
} from "../../editor/BlockNoteExtension.js";
import { Block } from "../../blocks/index.js";

/**
 * A single editor-wide extension that drives the source popup for blocks that
 * render a preview. Which blocks it activates on is decided by each spec's
 * `meta.hasPreview` flag, so individual blocks opt in rather than the extension
 * being configured with a block type.
 *
 * The extension is registered once (it's a default extension) and is a no-op
 * when no block declares `meta.hasPreview`.
 */
export const SourceBlockWithPreviewExtension = createExtension(
  ({ editor }: { editor: BlockNoteEditor<any> }) => {
    const store = createStore<{
      popupOpen: string | undefined;
      selected: string | undefined;
    }>({
      popupOpen: undefined,
      selected: undefined,
    });

    // A block has a preview iff its spec's implementation declares
    // `meta.hasPreview` (read from the spec, like the syntax-highlighting
    // extension reads `meta.highlight`).
    // At a gap, getTextCursorPosition reports a neighbour, not an active block.
    const blockHasPreview = (block: Block<any, any, any>) =>
      !(editor.prosemirrorState.selection instanceof GapCursor) &&
      !!editor.schema.blockSpecs[block.type]?.implementation.meta.hasPreview;

    const handleArrow =
      (direction: "prev" | "next") =>
      ({ editor }: { editor: BlockNoteEditor<any> }) => {
        const { block, prevBlock, nextBlock } = editor.getTextCursorPosition();
        if (!blockHasPreview(block) || store.state.popupOpen === block.id) {
          return false;
        }

        // A closed preview acts like a single node. Its hidden text cursor
        // can be anywhere in the source, so endOfTextblock isn't reliable.
        const { $head } = editor.prosemirrorState.selection;
        if ($head.parent.type.name === block.type && $head.depth >= 2) {
          const pos = direction === "prev" ? $head.before(-1) : $head.after(-1);
          const gap = new GapCursor($head.doc.resolve(pos));
          // Bookmark resolution falls back to a normal selection at invalid gaps.
          if (gap.getBookmark().resolve($head.doc) instanceof GapCursor) {
            editor.transact((tr) => tr.setSelection(gap).scrollIntoView());
            return true;
          }
        }

        const targetBlock = direction === "prev" ? prevBlock : nextBlock;
        if (!targetBlock) {
          return false;
        }

        editor.setTextCursorPosition(
          targetBlock.id,
          direction === "prev" ? "end" : "start",
        );

        return true;
      };

    return {
      key: "sourceBlockWithPreview",
      store,
      keyboardShortcuts: {
        // Toggles the popup, unless Enter inserts line breaks in the block
        // (`keyboard.enter: "line-break"`).
        Enter: ({ editor }) => {
          const { block } = editor.getTextCursorPosition();
          if (!blockHasPreview(block)) {
            return false;
          }

          if (
            store.state.popupOpen === block.id &&
            editor.schema.blockSpecs[block.type].implementation.keyboard(block)
              .enter === "line-break"
          ) {
            const view = editor.prosemirrorView!;
            view.dispatch(view.state.tr.insertText("\n"));

            return true;
          }

          editor.setTextCursorPosition(block.id, "end");
          store.setState((state) => ({
            ...state,
            popupOpen:
              store.state.popupOpen === block.id ? undefined : block.id,
          }));

          return true;
        },
        // Closes the popup.
        Escape: ({ editor }) => {
          const { block } = editor.getTextCursorPosition();
          if (!blockHasPreview(block) || store.state.popupOpen !== block.id) {
            return false;
          }

          editor.setTextCursorPosition(block.id, "end");

          store.setState((state) => ({ ...state, popupOpen: undefined }));

          return true;
        },
        // While the popup is open, selects the whole source instead of the
        // whole document.
        "Mod-a": ({ editor }) => {
          const { block } = editor.getTextCursorPosition();
          if (!blockHasPreview(block) || store.state.popupOpen !== block.id) {
            return false;
          }

          const view = editor.prosemirrorView!;
          const { $from } = view.state.selection;
          if ($from.parent.type.name !== block.type) {
            return false;
          }

          view.dispatch(
            view.state.tr.setSelection(
              TextSelection.create(view.state.doc, $from.start(), $from.end()),
            ),
          );

          return true;
        },
        // While the popup is closed, moves the selection straight to the previous/next block
        // instead of into the (hidden) source.
        ArrowUp: handleArrow("prev"),
        ArrowLeft: handleArrow("prev"),
        ArrowDown: handleArrow("next"),
        ArrowRight: handleArrow("next"),
      },
      mount: ({ dom, signal }) => {
        // Closes the popup when the selection leaves the block that owns it and tracks which block
        // the selection is in.
        const unsubscribeSelectionChange = editor.onSelectionChange(() => {
          const { block } = editor.getTextCursorPosition();

          const selected = blockHasPreview(block) ? block.id : undefined;
          const popupOpen =
            store.state.popupOpen && store.state.popupOpen !== selected
              ? undefined
              : store.state.popupOpen;

          if (
            selected === store.state.selected &&
            popupOpen === store.state.popupOpen
          ) {
            return;
          }

          store.setState((state) => ({ ...state, selected, popupOpen }));
        });
        signal.addEventListener("abort", unsubscribeSelectionChange);

        // Prevents editing of the hidden source while the popup is closed, and
        // removes the block on deletion while the popup is closed, whatever
        // its content. While the popup is open, deletion in an empty source
        // removes the block, or resets it if it has children. Handled here
        // rather than in `keyboardShortcuts` as it needs to match any
        // text-input key, which a keymap can't express.
        const handleKeyDown = (event: KeyboardEvent) => {
          if (!editor.isEditable) {
            return;
          }

          const { block } = editor.getTextCursorPosition();
          if (!blockHasPreview(block)) {
            return;
          }

          const editing = store.state.popupOpen === block.id;
          const deleting = event.key === "Backspace" || event.key === "Delete";
          // Let ProseMirror delete selections that reach into another block,
          // including a child, so only the selected content is deleted.
          const { $from, $to } = editor.prosemirrorState.selection;
          if (deleting && !$from.sameParent($to)) {
            return;
          }

          // Deleting in a visible source is left to ProseMirror. An empty
          // source has nothing to delete there, and a forward delete would let
          // core delete the next block and drop its text, as the `text*` source
          // can't hold its styles - so an empty source is handled below.
          const sourceEmpty =
            Array.isArray(block.content) && block.content.length === 0;
          if (editing && (!deleting || !sourceEmpty)) {
            return;
          }

          if (deleting) {
            event.preventDefault();
            event.stopImmediatePropagation();
            if (editing && block.children.length > 0) {
              // Removing the block would remove its children too, so reset it,
              // as core's Backspace does.
              const { implementation } = editor.schema.blockSpecs[block.type];
              editor.updateBlock(
                block.id,
                implementation.keyboard(block).resetsTo,
              );

              return;
            }
            editor.removeBlocks([block.id]);

            return;
          }

          if (
            (event.key.length === 1 && !event.ctrlKey && !event.metaKey) ||
            event.key === "Tab"
          ) {
            event.preventDefault();
            event.stopImmediatePropagation();
          }
        };
        dom.addEventListener("keydown", handleKeyDown, {
          capture: true,
          signal,
        });

        const handleBlur = () =>
          store.setState((state) => ({ ...state, popupOpen: undefined }));
        dom.addEventListener("blur", handleBlur, { capture: true, signal });
      },
    };
  },
);
