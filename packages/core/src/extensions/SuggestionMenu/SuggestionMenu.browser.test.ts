import { describe, expect } from "vite-plus/test";
import { server, userEvent } from "vite-plus/test/browser";

import { SuggestionMenu } from "./SuggestionMenu.js";

describe("SuggestionMenu", () => {
  it.for([
    { content: "Hello world", input: "/", triggers: ["/"], expected: "/" },
    { content: "img", input: ":", triggers: ["img:"], expected: "img:" },
    { content: "hello img", input: ":", triggers: ["img:"], expected: "img:" },
    { content: "img", input: ":", triggers: [":", "img:"], expected: "img:" },
    { content: "hello", input: ":", triggers: [":", "img:"], expected: ":" },
  ])(
    "opens $expected when typing $input after $content with triggers $triggers",
    async ({ content, input, triggers, expected }, { setupEditor }) => {
      const { editor } = await setupEditor({
        mountType: "dom",
        initialContent: [{ id: "paragraph", type: "paragraph", content }],
      });
      const menu = editor.getExtension(SuggestionMenu)!;
      // Register the short trigger first when it could shadow the longer one.
      for (const triggerCharacter of triggers) {
        menu.addSuggestionMenu({ triggerCharacter });
      }
      editor.setTextCursorPosition("paragraph", "end");
      expect(menu.store.state).toBeUndefined();

      editor.focus();
      await userEvent.keyboard(input);

      await expect
        .poll(() => menu.store.state)
        .toMatchObject({
          show: true,
          triggerCharacter: expected,
        });
      expect(editor.getBlock("paragraph")?.content).toEqual([
        { type: "text", text: content + input, styles: {} },
      ]);
    },
  );

  // Real composition can only be driven over CDP, so in Chromium.
  it.runIf(server.browser === "chromium").for([
    { content: "", text: "/", triggers: ["/"], expected: "/" },
    { content: "img", text: ":", triggers: [":", "img:"], expected: "img:" },
  ])(
    "opens $expected without disturbing the composition that types it",
    async (
      { content, text, triggers, expected },
      { imeComposition, setupEditor },
    ) => {
      const { editor } = await setupEditor({
        mountType: "dom",
        initialContent: [{ id: "paragraph", type: "paragraph", content }],
      });
      const menu = editor.getExtension(SuggestionMenu)!;
      for (const triggerCharacter of triggers) {
        menu.addSuggestionMenu({ triggerCharacter });
      }
      editor.setTextCursorPosition("paragraph", "end");
      editor.focus();
      const typed = [{ type: "text", text: content + text, styles: {} }];

      // iOS keeps the text selected until the user confirms it, and starts a
      // second composition if that selection is lost.
      await imeComposition([
        {
          type: "setComposition",
          text,
          selectionStart: 0,
          selectionEnd: text.length,
        },
      ]);
      await expect
        .poll(() => editor.getBlock("paragraph")?.content)
        .toEqual(typed);
      expect(document.getSelection()?.toString()).toBe(text);

      await imeComposition([{ type: "commit", text }]);
      await expect
        .poll(() => menu.store.state)
        .toMatchObject({ show: true, triggerCharacter: expected });
      expect(editor.getBlock("paragraph")?.content).toEqual(typed);
    },
  );

  it.for([
    { triggerCharacter: "/", shouldOpen: false },
    { triggerCharacter: "@", shouldOpen: true },
  ])(
    "opens in a table with $triggerCharacter only when allowed",
    async ({ triggerCharacter, shouldOpen }, { setupEditor }) => {
      const { editor } = await setupEditor({
        mountType: "dom",
        initialContent: [
          {
            id: "table",
            type: "table",
            content: {
              type: "tableContent",
              rows: [
                { cells: ["Cell 1", "Cell 2", "Cell 3"] },
                { cells: ["Cell 4", "Cell 5", "Cell 6"] },
              ],
            },
          },
        ],
      });
      const menu = editor.getExtension(SuggestionMenu)!;
      menu.addSuggestionMenu({
        triggerCharacter,
        // Use the same table filter as BlockNote's default suggestion menu.
        shouldOpen: shouldOpen
          ? undefined
          : (tr) => !tr.selection.$from.parent.type.isInGroup("tableContent"),
      });
      editor.setTextCursorPosition("table", "start");
      expect(menu.store.state).toBeUndefined();

      editor.focus();
      await userEvent.keyboard(triggerCharacter);

      await expect
        .poll(() => editor.domElement!.querySelector("td")?.textContent)
        .toBe(`${triggerCharacter}Cell 1`);
      if (shouldOpen) {
        await expect
          .poll(() => menu.store.state)
          .toMatchObject({
            show: true,
            triggerCharacter,
          });
      } else {
        expect(menu.store.state).toBeUndefined();
      }
    },
  );

  it("updates the reference position only for ancestor scrolls in an iframe", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const frame = document.createElement("iframe");
    document.body.appendChild(frame);
    onTestFinished(() => frame.remove());

    const frameDocument = frame.contentDocument!;
    const ancestor = frameDocument.createElement("div");
    const container = frameDocument.createElement("div");
    const menuElement = frameDocument.createElement("div");
    ancestor.append(container, menuElement);
    frameDocument.body.appendChild(ancestor);

    const { editor } = await setupEditor({ mountType: false });
    editor.mount(container);
    onTestFinished(() => editor.unmount());
    const menu = editor.getExtension(SuggestionMenu)!;
    menu.openSuggestionMenu("/");
    const initialPosition = menu.store.state?.referencePos;
    expect(initialPosition).toBeDefined();

    menuElement.dispatchEvent(new Event("scroll"));
    expect(menu.store.state?.referencePos).toBe(initialPosition);

    ancestor.dispatchEvent(new Event("scroll"));
    expect(menu.store.state?.referencePos).not.toBe(initialPosition);
  });

  it("does not throw when the menu opens while not editable (#2701)", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({ mountType: "dom" });
    editor.setTextCursorPosition(editor.document[0].id, "end");

    // The menu view never gets shown, so its state stays undefined.
    editor.isEditable = false;

    expect(() =>
      editor
        .getExtension(SuggestionMenu)!
        .openSuggestionMenu("/", { deleteTriggerCharacter: true }),
    ).not.toThrow();
  });

  // Without a typed trigger character the whole block is decorated. Wrapping it
  // would take it out of its parent, and out of any layout set on the parent's
  // direct children.
  it("keeps the block in place when opened without typing a trigger", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: "dom",
      initialContent: [{ id: "paragraph", type: "paragraph" }],
    });
    const menu = editor.getExtension(SuggestionMenu)!;
    menu.addSuggestionMenu({ triggerCharacter: "/" });
    editor.setTextCursorPosition("paragraph");
    const block = editor.domElement!.querySelector(
      '.bn-block-outer[data-id="paragraph"]',
    )!;
    const parent = block.parentElement;

    menu.openSuggestionMenu("/");

    await expect.poll(() => menu.store.state).toMatchObject({ show: true });
    expect(block.isConnected).toBe(true);
    expect(block.parentElement).toBe(parent);
    // The menu is still anchored to the block.
    expect(menu.store.state!.referencePos).toEqual(
      block.getBoundingClientRect().toJSON(),
    );

    menu.closeMenu();

    expect(block.className).not.toContain("bn-suggestion-decorator");
  });
});
