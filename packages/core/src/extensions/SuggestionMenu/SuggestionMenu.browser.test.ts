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

  it.runIf(server.browser === "chromium")(
    "anchors the menu while the IME owns the trigger and query",
    async ({ imeComposition, setupEditor, onTestFinished }) => {
      const ancestor = document.createElement("div");
      ancestor.style.cssText = "height: 150px; overflow: auto";
      const container = document.createElement("div");
      const sibling = document.createElement("div");
      sibling.style.height = "300px";
      ancestor.append(container, sibling);
      document.body.appendChild(ancestor);
      onTestFinished(() => ancestor.remove());

      const { editor } = await setupEditor({ mountType: false });
      editor.mount(container);
      onTestFinished(() => editor.unmount());
      const menu = editor.getExtension(SuggestionMenu)!;
      menu.addSuggestionMenu({ triggerCharacter: "@" });
      editor.setTextCursorPosition(editor.document[0].id, "start");
      editor.focus();

      for (const text of ["@", "@さくら"]) {
        await imeComposition([
          {
            type: "setComposition",
            text,
            selectionStart: 0,
            selectionEnd: text.length,
          },
        ]);
        await expect
          .poll(() => menu.store.state)
          .toMatchObject({ show: true, query: text.slice(1) });
        expect(document.getSelection()?.toString()).toBe(text);
      }

      const initial = menu.store.state!.referencePos;
      sibling.dispatchEvent(new Event("scroll"));
      expect(menu.store.state!.referencePos).toBe(initial);

      ancestor.scrollTop += 20;
      ancestor.dispatchEvent(new Event("scroll"));
      expect(menu.store.state!.referencePos.top).toBeCloseTo(initial.top - 20);
      expect(document.getSelection()?.toString()).toBe("@さくら");

      await imeComposition([{ type: "commit", text: "@桜" }]);
      await expect
        .poll(() => menu.store.state)
        .toMatchObject({ show: true, query: "桜" });
    },
  );

  it.runIf(server.browser === "chromium").for([
    { typed: "/", marked: "さくら", commit: "桜", expected: "/桜" },
    { typed: "@sa", marked: "@さくら", commit: "@桜", expected: "@桜" },
    { typed: "@", marked: "@さくら", commit: "＠桜", expected: "＠桜" },
  ])(
    "filters $marked and commits $commit in an open menu",
    async (
      { typed, marked, commit, expected },
      { imeComposition, setupEditor },
    ) => {
      const trigger = typed[0];
      const { editor } = await setupEditor({
        mountType: "dom",
        initialContent: [{ id: "paragraph", type: "paragraph" }],
      });
      const menu = editor.getExtension(SuggestionMenu)!;
      menu.addSuggestionMenu({ triggerCharacter: trigger });
      editor.setTextCursorPosition("paragraph");
      editor.focus();
      await userEvent.keyboard(typed);
      await expect.poll(() => menu.store.state?.show).toBe(true);

      // The keyboard can also include the trigger in the marked text.
      await imeComposition([
        {
          type: "setComposition",
          text: marked,
          selectionStart: 0,
          selectionEnd: marked.length,
          ...(marked.startsWith(trigger) && { replacementEnd: typed.length }),
        },
      ]);
      await expect
        .poll(() => menu.store.state)
        .toMatchObject({ show: true, query: "さくら" });
      expect(document.getSelection()?.toString()).toBe(marked);

      await imeComposition([{ type: "commit", text: commit }]);
      await expect
        .poll(() => editor.getBlock("paragraph")?.content)
        .toEqual([{ type: "text", text: expected, styles: {} }]);
      await expect
        .poll(() => menu.store.state)
        .toMatchObject(
          expected.startsWith(trigger)
            ? { show: true, query: "桜" }
            : { show: false },
        );
    },
  );

  it.for(["日本", ""])(
    "skips a transient empty query when the IME commits '%s'",
    async (commit, { setupEditor }) => {
      const { editor } = await setupEditor({ mountType: "dom" });
      const menu = editor.getExtension(SuggestionMenu)!;
      menu.openSuggestionMenu("@", { deleteTriggerCharacter: true });
      expect(menu.store.state?.query).toBe("");

      const dom = editor.domElement!;
      dom.dispatchEvent(new CompositionEvent("compositionstart"));
      const start = editor.prosemirrorView.state.selection.from;
      editor.transact((tr) => tr.insertText("にほん"));

      // iOS deletes the marked text before inserting the committed word.
      editor.transact((tr) => tr.delete(start, tr.selection.to));
      expect(menu.store.state?.query).toBe("にほん");
      if (commit) {
        editor.transact((tr) => tr.insertText(commit));
      }
      dom.dispatchEvent(new CompositionEvent("compositionend"));

      await new Promise(requestAnimationFrame);
      expect(menu.store.state).toMatchObject({ show: true, query: commit });
    },
  );

  it.for([
    { inserted: "@桜", next: "@", query: "桜" },
    { inserted: "", next: null, query: "" },
    { inserted: "", next: "/", query: "" },
  ])(
    "handles a split composition commit with $next as the next menu",
    async ({ inserted, next, query }, { setupEditor }) => {
      const { editor } = await setupEditor({
        mountType: "dom",
        initialContent: [{ id: "paragraph", type: "paragraph" }],
      });
      const menu = editor.getExtension(SuggestionMenu)!;
      menu.openSuggestionMenu("@", { deleteTriggerCharacter: true });
      const content = editor.domElement!.querySelector(".bn-inline-content")!;

      // Model the separate delete and insert events sent by the Kana keyboard.
      function replace(text: string) {
        const node = document.createTextNode(text);
        content.replaceChildren(node);
        document.getSelection()!.collapse(node, text.length);
        content.dispatchEvent(
          new InputEvent("input", {
            inputType: text ? "insertFromComposition" : "deleteCompositionText",
            bubbles: true,
            isComposing: true,
            data: text,
          }),
        );
      }

      content.dispatchEvent(
        new CompositionEvent("compositionstart", { bubbles: true }),
      );
      replace("");
      await expect
        .poll(() => editor.getBlock("paragraph")?.content)
        .toEqual([]);
      expect(menu.shown()).toBe(true);
      if (inserted) {
        replace(inserted);
      }
      content.dispatchEvent(
        new CompositionEvent("compositionend", { bubbles: true }),
      );
      if (next === "/") {
        menu.openSuggestionMenu("/", { deleteTriggerCharacter: true });
      }

      // A pending dismissal must not close the menu opened in the same frame.
      await new Promise(requestAnimationFrame);
      expect(menu.store.state).toMatchObject(
        next ? { show: true, triggerCharacter: next, query } : { show: false },
      );
    },
  );

  it.runIf(server.browser === "chromium").for(["item", "suffix", "block"])(
    "limits clearing an IME query to its marked text ($0)",
    async (target, { imeComposition, setupEditor }) => {
      const { editor } = await setupEditor({
        mountType: "dom",
        initialContent: [
          { id: "first", type: "paragraph", content: "tail" },
          { id: "last", type: "paragraph", content: "next" },
        ],
      });
      const menu = editor.getExtension(SuggestionMenu)!;
      editor.setTextCursorPosition("first", "start");
      menu.openSuggestionMenu("@", { deleteTriggerCharacter: true });
      // The marked segment can move without changing the composing text.
      const text = "さくら";
      for (let i = 0; i < text.length; i++) {
        await imeComposition([
          {
            type: "setComposition",
            text,
            selectionStart: i,
            selectionEnd: i + 1,
          },
        ]);
        await expect
          .poll(() => menu.store.state)
          .toMatchObject({
            show: true,
            query: text.slice(0, i + 1),
          });
      }

      if (target === "item") {
        menu.closeMenu();
      } else if (target === "block") {
        editor.setSelection("first", "last");
      } else {
        await userEvent.keyboard("{Shift>}{ArrowRight}{/Shift}");
      }
      await expect.poll(() => menu.shown()).toBe(false);

      // A click already in progress must not clear a selection that moved away.
      menu.clearQuery();
      expect(editor.getBlock("first")?.content).toEqual([
        {
          type: "text",
          text: target === "item" ? "tail" : "@さくらtail",
          styles: {},
        },
      ]);
      expect(editor.getBlock("last")?.content).toEqual([
        { type: "text", text: "next", styles: {} },
      ]);
    },
  );

  it.runIf(server.browser === "chromium")(
    "clears a composing query across a hard break",
    async ({ imeComposition, setupEditor }) => {
      const { editor } = await setupEditor({
        mountType: "dom",
        initialContent: [
          { id: "paragraph", type: "paragraph", content: "tail" },
        ],
      });
      const menu = editor.getExtension(SuggestionMenu)!;
      menu.addSuggestionMenu({ triggerCharacter: "/" });
      editor.setTextCursorPosition("paragraph", "start");
      editor.focus();
      await userEvent.keyboard("/{Shift>}{Enter}{/Shift}b");
      await imeComposition([{ type: "setComposition", text: "さ" }]);
      await expect
        .poll(() => menu.store.state)
        .toMatchObject({ show: true, query: "bさ" });

      menu.closeMenu();
      menu.clearQuery();
      expect(editor.getBlock("paragraph")?.content).toEqual([
        { type: "text", text: "tail", styles: {} },
      ]);
    },
  );

  it.runIf(server.browser === "chromium").for(["explicit", "implicit"])(
    "keeps text inserted before a composing query ($0)",
    async (mode, { imeComposition, setupEditor }) => {
      const { editor } = await setupEditor({
        mountType: "dom",
        initialContent: [{ id: "paragraph", type: "paragraph", content: "x" }],
      });
      const menu = editor.getExtension(SuggestionMenu)!;
      editor.setTextCursorPosition("paragraph", "end");
      menu.openSuggestionMenu("@", {
        deleteTriggerCharacter: mode === "explicit",
      });
      await imeComposition([{ type: "setComposition", text: "あ" }]);
      await expect
        .poll(() => menu.store.state)
        .toMatchObject({ show: true, query: "あ" });

      editor.transact((tr) => tr.insertText("y", tr.selection.$from.start()));
      expect(menu.store.state).toMatchObject({ show: true, query: "あ" });
      menu.closeMenu();
      menu.clearQuery();
      expect(editor.getBlock("paragraph")?.content).toEqual([
        { type: "text", text: "yx", styles: {} },
      ]);
    },
  );

  it("tracks edits before a temporarily removed trigger", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: "dom",
      initialContent: [{ id: "paragraph", type: "paragraph", content: "x" }],
    });
    const menu = editor.getExtension(SuggestionMenu)!;
    editor.setTextCursorPosition("paragraph", "end");
    menu.openSuggestionMenu("@", { deleteTriggerCharacter: true });
    const dom = editor.domElement!;
    dom.dispatchEvent(new CompositionEvent("compositionstart"));
    editor.transact((tr) =>
      tr.delete(tr.selection.from - 1, tr.selection.from),
    );
    expect(menu.shown()).toBe(true);

    editor.transact((tr) => tr.insertText("y", tr.selection.$from.start()));
    expect(menu.shown()).toBe(true);
    editor.insertInlineContent("@桜");
    dom.dispatchEvent(new CompositionEvent("compositionend"));
    await expect
      .poll(() => menu.store.state)
      .toMatchObject({ show: true, query: "桜" });
  });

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
