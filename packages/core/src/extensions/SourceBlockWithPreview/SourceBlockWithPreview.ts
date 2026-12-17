import { GapCursor } from "@tiptap/pm/gapcursor";
import type { ResolvedPos } from "@tiptap/pm/model";
import { TextSelection } from "prosemirror-state";

import type { BlockNoteEditor } from "../../editor/BlockNoteEditor.js";
import {
  createExtension,
  createStore,
} from "../../editor/BlockNoteExtension.js";
import { Block } from "../../blocks/index.js";

/**
 * `findFrom` is how the gap cursor plugin itself looks up the gap in a
 * direction, but `prosemirror-gapcursor` marks it internal and leaves it out
 * of its published types.
 */
function findGapCursor($pos: ResolvedPos, dir: 1 | -1): ResolvedPos | null {
  return (
    GapCursor as unknown as {
      findFrom: (
        pos: ResolvedPos,
        dir: 1 | -1,
        mustMove?: boolean,
      ) => ResolvedPos | null;
    }
  ).findFrom($pos, dir, true);
}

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
    const blockHasPreview = (block: Block<any, any, any>) =>
      !!editor.schema.blockSpecs[block.type]?.implementation.meta.hasPreview;

    // Whether a block can show a caret of its own. A preview block's source is
    // hidden behind its preview while the popup is closed, and a block without
    // content (an image, a file, ...) has no text at all, so neither shows
    // where the cursor is.
    const blockShowsCaret = (block: Block<any, any, any>) =>
      !blockHasPreview(block) &&
      editor.schema.blockSchema[block.type].content !== "none";

    const handleArrow =
      (direction: "prev" | "next") =>
      ({ editor }: { editor: BlockNoteEditor<any> }) => {
        const view = editor.prosemirrorView!;
        const { selection } = view.state;

        const { block, prevBlock, nextBlock } = editor.getTextCursorPosition();

        // A gap cursor is between blocks, not in a block's source. Moving on
        // from it skips the preview block the gap sits before, so the arrows
        // don't stop on a source it can't show.
        if (selection instanceof GapCursor) {
          if (
            direction === "next" &&
            blockHasPreview(block) &&
            store.state.popupOpen !== block.id &&
            nextBlock
          ) {
            editor.setTextCursorPosition(nextBlock.id, "start");

            return true;
          }

          return false;
        }

        if (!blockHasPreview(block) || store.state.popupOpen === block.id) {
          return false;
        }

        const targetBlock = direction === "prev" ? prevBlock : nextBlock;
        if (!targetBlock) {
          return false;
        }

        // Landing on the gap before a block that can't show a caret keeps the
        // blocks on either side reachable: jumping over the gap would leave no
        // way to put a block between two preview blocks (e.g. two equations).
        if (
          !blockShowsCaret(targetBlock) &&
          selection instanceof TextSelection
        ) {
          const $pos = view.state.doc.resolve(
            direction === "prev"
              ? selection.$from.before()
              : selection.$to.after(),
          );
          const gap = findGapCursor($pos, direction === "prev" ? -1 : 1);
          if (gap) {
            view.dispatch(view.state.tr.setSelection(new GapCursor(gap)));

            return true;
          }
        }

        editor.setTextCursorPosition(
          targetBlock.id,
          direction === "prev" ? "end" : "start",
        );

        return true;
      };

    // With a gap cursor the block APIs below report the block after the gap,
    // which the source popup doesn't own: the gap belongs to no block.
    const gapCursorSelected = () =>
      editor.prosemirrorView?.state.selection instanceof GapCursor;

    return {
      key: "sourceBlockWithPreview",
      store,
      keyboardShortcuts: {
        // Toggles the popup, unless Enter inserts line breaks in the block
        // (`keyboard.enter: "line-break"`).
        Enter: ({ editor }) => {
          if (gapCursorSelected()) {
            return false;
          }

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
          if (gapCursorSelected()) {
            return false;
          }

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
          if (gapCursorSelected()) {
            return false;
          }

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

          const selected =
            !gapCursorSelected() && blockHasPreview(block)
              ? block.id
              : undefined;
          const popupOpen =
            store.state.popupOpen && store.state.popupOpen !== block.id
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

        // While the popup is closed, prevents editing of the (hidden) source. Handled here rather
        // than in `keyboardShortcuts` as it needs to match any text-input key, which a keymap
        // can't express.
        const handleKeyDown = (event: KeyboardEvent) => {
          if (!editor.isEditable || gapCursorSelected()) {
            return;
          }

          const { block } = editor.getTextCursorPosition();
          if (!blockHasPreview(block) || store.state.popupOpen === block.id) {
            return;
          }

          if (event.key === "Backspace" || event.key === "Delete") {
            event.preventDefault();
            event.stopImmediatePropagation();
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
