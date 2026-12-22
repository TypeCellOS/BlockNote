import { describe, expect } from "vite-plus/test";

import { testDocument } from "../testUtil.js";
import { textAnswer } from "../testUtilChat.js";
import { edit } from "../testUtilReview.js";
import {
  aiEditorOptions,
  aiMenuOf,
  setupMenu,
  shownSelection,
} from "../testUtilUI.js";

// The state of the AI menu of an editor. The menu itself is in
// `components/AIMenu`.

describe("AIMenuExtension", () => {
  it("opens below the last selected block, shows the selection, and makes the editor read-only", async ({
    setupEditor,
    selectText,
  }) => {
    const { editor } = await setupEditor({
      mountType: "dom",
      initialContent: testDocument,
      ...aiEditorOptions(),
    });
    editor.focus();
    selectText(editor, "Second paragraph.");
    const menu = aiMenuOf(editor);

    menu.openAIMenuAtSelection();

    expect(menu.store.state.aiMenuState).toEqual({ blockId: "p2" });
    expect(shownSelection(editor)).toBe("Second paragraph.");
    expect(editor.isEditable).toBe(false);
  });

  it("opens at the block of the cursor if no text is selected", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: "dom",
      initialContent: testDocument,
      ...aiEditorOptions(),
    });
    editor.setTextCursorPosition("p1", "end");
    const menu = aiMenuOf(editor);

    menu.openAIMenuAtSelection();

    expect(menu.store.state.aiMenuState).toEqual({ blockId: "p1" });
  });

  it("closes: the selection does not show, the editor is editable again and has the focus", async ({
    setupEditor,
    selectText,
  }) => {
    const { editor } = await setupEditor({
      mountType: "dom",
      initialContent: testDocument,
      ...aiEditorOptions(),
    });
    editor.focus();
    selectText(editor, "Second paragraph.");
    const menu = aiMenuOf(editor);
    menu.openAIMenuAtSelection();

    menu.closeAIMenu();

    expect(menu.store.state.aiMenuState).toBe("closed");
    expect(shownSelection(editor)).toBe("");
    expect(editor.isEditable).toBe(true);
    expect(editor.isFocused()).toBe(true);
  });

  it("keeps the lock of a different owner at the close", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: "dom",
      initialContent: testDocument,
      ...aiEditorOptions(),
    });
    editor.setTextCursorPosition("p1", "end");
    const menu = aiMenuOf(editor);
    menu.openAIMenuAtSelection();
    const release = editor.acquireEditingLock();

    menu.closeAIMenu();

    expect(editor.isEditable).toBe(false);
    release();
    expect(editor.isEditable).toBe(true);
  });

  it("moves an open menu to a different block, and does not open a closed menu", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: "dom",
      initialContent: testDocument,
      ...aiEditorOptions(),
    });
    const menu = aiMenuOf(editor);

    menu.moveAIMenuToBlock("p2");
    expect(menu.store.state.aiMenuState).toBe("closed");

    menu.openAIMenuAtBlock("title");
    menu.moveAIMenuToBlock("p2");
    expect(menu.store.state.aiMenuState).toEqual({ blockId: "p2" });
  });

  it("follows the review of the agent: below the last change in the document during the review, and closed at its end", async ({
    setupEditor,
  }) => {
    // The agent changes the second paragraph first, and then the title.
    const { editor, agent, chat, menu } = await setupMenu(setupEditor, [
      edit("Second paragraph.", "Second text.", "A shorter text."),
      edit("Title", "New title", "A clearer title."),
      textAnswer("Done."),
    ]);
    editor.setTextCursorPosition("title", "end");
    menu.openAIMenuAtSelection();

    await agent.send(chat, { text: "Make the document shorter." });

    // The last change in the sequence of the document is in the second
    // paragraph: below it, the menu covers no change.
    expect(menu.store.state.aiMenuState).toEqual({ blockId: "p2" });

    agent.acceptAll();

    expect(menu.store.state.aiMenuState).toBe("closed");
  });

  it("opens with Mod-j at the selection", async ({
    setupEditor,
    selectText,
    pressKey,
    MOD,
  }) => {
    const { editor } = await setupEditor({
      mountType: "dom",
      initialContent: testDocument,
      ...aiEditorOptions(),
    });
    editor.focus();
    selectText(editor, "First paragraph.");

    await pressKey(`${MOD}+j`);

    expect(aiMenuOf(editor).store.state.aiMenuState).toEqual({
      blockId: "p1",
    });
  });
});
