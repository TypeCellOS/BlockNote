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
