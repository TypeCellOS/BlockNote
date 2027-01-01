import { afterEach, describe, expect, vi } from "vite-plus/test";
import type { BlockNoteEditor } from "../editor/BlockNoteEditor.js";
import { getDefaultSlashMenuItems } from "../extensions/SuggestionMenu/getDefaultSlashMenuItems.js";
import {
  installHeadlessPlugins,
  pressHeadlessKey,
} from "../extensions/testHeadlessEditor.js";
import { formatKeyboardShortcut, isAppleOS } from "../util/browser.js";
import {
  getBlockTypeShortcut,
  matchesBlockTypeShortcutModifiers,
} from "./blockTypeShortcuts.js";

function blockTypeModifiers(): Omit<KeyboardEventInit, "key"> {
  return isAppleOS()
    ? { metaKey: true, altKey: true }
    : { ctrlKey: true, shiftKey: true };
}

describe("getBlockTypeShortcut", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("uses Mod-Alt on macOS and formats as ⌘-Opt", () => {
    vi.stubGlobal("navigator", { platform: "MacIntel", userAgent: "" });
    const shortcut = getBlockTypeShortcut("1");
    expect(shortcut).toBe("Mod-Alt-1");
    expect(formatKeyboardShortcut(shortcut)).toBe("⌘-Opt-1");
    expect(formatKeyboardShortcut(getBlockTypeShortcut(">"))).toBe("⌘-Opt->");
    expect(
      matchesBlockTypeShortcutModifiers({
        metaKey: true,
        altKey: true,
        ctrlKey: false,
        shiftKey: false,
      } as KeyboardEvent),
    ).toBe(true);
    expect(
      matchesBlockTypeShortcutModifiers({
        ctrlKey: true,
        shiftKey: true,
        metaKey: false,
        altKey: false,
      } as KeyboardEvent),
    ).toBe(false);
  });

  it("uses Mod-Alt on iOS/iPadOS", () => {
    vi.stubGlobal("navigator", {
      platform: "iPhone",
      userAgent: "AppleWebKit/605.1.15 Mobile/15E148",
    });
    expect(getBlockTypeShortcut("7")).toBe("Mod-Alt-7");
  });

  it("uses Ctrl-Shift on Windows", () => {
    vi.stubGlobal("navigator", { platform: "Win32", userAgent: "" });
    expect(getBlockTypeShortcut("1")).toBe("Ctrl-Shift-1");
    expect(
      matchesBlockTypeShortcutModifiers({
        ctrlKey: true,
        shiftKey: true,
        metaKey: false,
        altKey: false,
      } as KeyboardEvent),
    ).toBe(true);
    expect(
      matchesBlockTypeShortcutModifiers({
        ctrlKey: true,
        altKey: true,
        shiftKey: false,
        metaKey: false,
      } as KeyboardEvent),
    ).toBe(false);
  });

  it("uses Ctrl-Shift on Linux", () => {
    vi.stubGlobal("navigator", { platform: "Linux x86_64", userAgent: "" });
    expect(getBlockTypeShortcut(".")).toBe("Ctrl-Shift-.");
  });

  it("uses Ctrl-Shift when navigator is unavailable (SSR)", () => {
    vi.stubGlobal("navigator", undefined);
    expect(getBlockTypeShortcut("`")).toBe("Ctrl-Shift-`");
  });
});

describe("Block-type shortcuts", () => {
  const it = globalThis.it.extend<{ editor: BlockNoteEditor }>({
    editor: async ({ setupEditor }, use) => {
      const { editor } = await setupEditor({
        initialContent: [
          { id: "test-paragraph", type: "paragraph", content: "Hello" },
          { id: "test-image", type: "image" },
        ],
      });
      installHeadlessPlugins(editor);
      await use(editor);
    },
  });

  it("converts a block into a paragraph on 0 (direct key and keyCode fallback)", ({
    editor,
  }) => {
    editor.updateBlock("test-paragraph", {
      type: "heading",
      props: { level: 1 },
    });
    editor.setTextCursorPosition("test-paragraph", "end");
    pressHeadlessKey(editor, {
      key: "0",
      ...blockTypeModifiers(),
    });
    expect(editor.document[0].type).toBe("paragraph");

    editor.updateBlock("test-paragraph", { type: "quote", props: {} });
    editor.setTextCursorPosition("test-paragraph", "end");
    pressHeadlessKey(editor, {
      key: ")",
      keyCode: 48,
      ...blockTypeModifiers(),
    });
    expect(editor.document[0].type).toBe("paragraph");
  });

  it.for([1, 2, 3, 4, 5, 6] as const)(
    "toggles heading level %i and paragraph",
    (level, { editor }) => {
      editor.setTextCursorPosition("test-paragraph", "end");
      pressHeadlessKey(editor, {
        key: String(level),
        ...blockTypeModifiers(),
      });
      expect(editor.document[0].type).toBe("heading");
      expect((editor.document[0].props as { level: number }).level).toBe(level);

      pressHeadlessKey(editor, {
        key: String(level),
        ...blockTypeModifiers(),
      });
      expect(editor.document[0].type).toBe("paragraph");
    },
  );

  it("switches heading level instead of toggling to paragraph when level differs", ({
    editor,
  }) => {
    editor.updateBlock("test-paragraph", {
      type: "heading",
      props: { level: 1 },
    });
    editor.setTextCursorPosition("test-paragraph", "end");
    pressHeadlessKey(editor, {
      key: "2",
      ...blockTypeModifiers(),
    });
    expect(editor.document[0].type).toBe("heading");
    expect((editor.document[0].props as { level: number }).level).toBe(2);
  });

  it("converts a toggle heading of the same level to a regular heading before reverting to paragraph", ({
    editor,
  }) => {
    editor.updateBlock("test-paragraph", {
      type: "heading",
      props: { level: 2, isToggleable: true },
    });
    editor.setTextCursorPosition("test-paragraph", "end");

    pressHeadlessKey(editor, {
      key: "2",
      ...blockTypeModifiers(),
    });
    expect(editor.document[0].type).toBe("heading");
    expect(editor.document[0].props).toMatchObject({
      level: 2,
      isToggleable: false,
    });

    pressHeadlessKey(editor, {
      key: "2",
      ...blockTypeModifiers(),
    });
    expect(editor.document[0].type).toBe("paragraph");
  });

  it.for([
    ["numberedListItem", "7", 55, "&"],
    ["bulletListItem", "8", 56, "*"],
    ["checkListItem", "9", 57, "("],
    ["quote", ".", 190, ">"],
    ["codeBlock", "`", 192, "~"],
  ] as const)(
    "toggles paragraph and %s via %s (direct key and keyCode fallback)",
    ([expectedType, key, keyCode, fallbackKey], { editor }) => {
      editor.setTextCursorPosition("test-paragraph", "end");
      pressHeadlessKey(editor, {
        key,
        ...blockTypeModifiers(),
      });
      expect(editor.document[0].type).toBe(expectedType);

      // Pressing the same shortcut again reverts to paragraph.
      pressHeadlessKey(editor, {
        key,
        ...blockTypeModifiers(),
      });
      expect(editor.document[0].type).toBe("paragraph");

      // Verify the keyCode fallback path toggles both ways as well.
      editor.setTextCursorPosition("test-paragraph", "end");
      pressHeadlessKey(editor, {
        key: fallbackKey,
        keyCode,
        ...blockTypeModifiers(),
      });
      expect(editor.document[0].type).toBe(expectedType);

      pressHeadlessKey(editor, {
        key: fallbackKey,
        keyCode,
        ...blockTypeModifiers(),
      });
      expect(editor.document[0].type).toBe("paragraph");
    },
  );

  it.for([
    ["paragraph", "0"],
    ["numberedListItem", "7"],
    ["bulletListItem", "8"],
    ["checkListItem", "9"],
    ["quote", "."],
  ] as const)(
    "ignores %s shortcut on a block without inline content",
    ([, key], { editor }) => {
      editor.setTextCursorPosition("test-image");
      pressHeadlessKey(editor, {
        key,
        ...blockTypeModifiers(),
      });
      expect(editor.document[1].type).toBe("image");
    },
  );

  it("toggles heading level 6 and paragraph on Dead + Digit6", ({ editor }) => {
    editor.setTextCursorPosition("test-paragraph", "end");
    pressHeadlessKey(editor, {
      key: "Dead",
      code: "Digit6",
      keyCode: 54,
      ...blockTypeModifiers(),
    });

    expect(editor.document[0].type).toBe("heading");
    expect((editor.document[0].props as { level: number }).level).toBe(6);

    pressHeadlessKey(editor, {
      key: "Dead",
      code: "Digit6",
      keyCode: 54,
      ...blockTypeModifiers(),
    });
    expect(editor.document[0].type).toBe("paragraph");
  });

  it("matches all slash menu badges to the platform block-type shortcuts", ({
    editor,
  }) => {
    const items = getDefaultSlashMenuItems(editor);
    const badgeByKey = new Map(items.map((item) => [item.key, item.badge]));
    const expected = (key: string) =>
      formatKeyboardShortcut(getBlockTypeShortcut(key));

    expect(badgeByKey.get("paragraph")).toBe(expected("0"));
    expect(badgeByKey.get("heading")).toBe(expected("1"));
    expect(badgeByKey.get("heading_2")).toBe(expected("2"));
    expect(badgeByKey.get("heading_3")).toBe(expected("3"));
    expect(badgeByKey.get("heading_4")).toBe(expected("4"));
    expect(badgeByKey.get("heading_5")).toBe(expected("5"));
    expect(badgeByKey.get("heading_6")).toBe(expected("6"));
    expect(badgeByKey.get("numbered_list")).toBe(expected("7"));
    expect(badgeByKey.get("bullet_list")).toBe(expected("8"));
    expect(badgeByKey.get("check_list")).toBe(expected("9"));
    expect(badgeByKey.get("quote")).toBe(expected(">"));
    expect(badgeByKey.get("code_block")).toBe(expected("`"));
    expect(badgeByKey.get("toggle_list")).toBeUndefined();
  });
});
