import { Plugin } from "prosemirror-state";
import type { BlockNoteEditor } from "../editor/BlockNoteEditor.js";
import { isAppleOS } from "../util/browser.js";

/**
 * Returns the platform-appropriate keymap string for changing a block's type:
 * `Mod-Alt-<key>` (Cmd+Option) on Apple OSes and `Ctrl-Shift-<key>` elsewhere.
 *
 * - On Windows, `Ctrl+Alt` is aliased to `AltGr` on international layouts
 *   (e.g. Dutch, where `Ctrl+Alt+1` inserts `¡`), and `prosemirror-keymap`
 *   skips its `keyCode` fallback for Windows `Ctrl+Alt`.
 * - On macOS, `Cmd+Option` works reliably via `prosemirror-keymap`'s fallback
 *   and avoids macOS's `Cmd+Shift+3/4/5` screenshot shortcuts.
 */
export function getBlockTypeShortcut(key: string): string {
  return isAppleOS() ? `Mod-Alt-${key}` : `Ctrl-Shift-${key}`;
}

export function matchesBlockTypeShortcutModifiers(
  event: KeyboardEvent,
): boolean {
  return isAppleOS()
    ? Boolean(
        event.metaKey && event.altKey && !event.ctrlKey && !event.shiftKey,
      )
    : Boolean(
        event.ctrlKey && event.shiftKey && !event.altKey && !event.metaKey,
      );
}

/**
 * Handles `event.key === "Dead"` fallback for block-type shortcuts whose key
 * is a dead key on international layouts (e.g. `6`/`^` and `` ` ``/`~` on Dutch
 * and US-International). `prosemirror-keymap` skips its `keyCode` fallback
 * whenever `event.key.length !== 1`, so `"Dead"` never matches there.
 */
export function createDeadKeyShortcutPlugin(
  handlers: Readonly<Record<string, () => boolean>>,
): Plugin {
  return new Plugin({
    props: {
      handleKeyDown: (_view, event) => {
        if (event.key !== "Dead" || !matchesBlockTypeShortcutModifiers(event)) {
          return false;
        }
        return Object.hasOwn(handlers, event.code)
          ? handlers[event.code]()
          : false;
      },
    },
  });
}

/**
 * Toggles the current inline block between the target block type/props and a
 * paragraph. If `matches` returns `true` for the current block, it reverts
 * to a paragraph; otherwise it updates to `{ type, props }`.
 */
export function toggleBlockType(
  editor: BlockNoteEditor<any, any, any>,
  type: string,
  props: Record<string, unknown> = {},
  matches: (block: { type: string; props: Record<string, any> }) => boolean = (
    block,
  ) => block.type === type,
): boolean {
  const { block } = editor.getTextCursorPosition();
  const togglingBack = matches(block);

  // Check `matches` before the inline-content guard so `content: "plain"`
  // blocks like `codeBlock` can still toggle back to a paragraph.
  if (
    !togglingBack &&
    editor.schema.blockSchema[block.type].content !== "inline"
  ) {
    return false;
  }

  editor.updateBlock(
    block,
    togglingBack ? { type: "paragraph", props: {} } : { type, props },
  );
  // When `updateBlock` replaces a block's content atomically (e.g. stripping
  // marks from a styled paragraph when converting to a `codeBlock`), ProseMirror
  // maps the selection onto the next block. Keep the cursor in the toggled
  // block so pressing the shortcut again toggles it back.
  if (editor.getTextCursorPosition().block.id !== block.id) {
    editor.setTextCursorPosition(block.id, "end");
  }
  return true;
}
