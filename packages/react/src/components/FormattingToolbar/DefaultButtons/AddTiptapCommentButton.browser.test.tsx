import { createExtension } from "@blocknote/core";
import { Extension } from "@tiptap/core";
import { describe, expect, vi } from "vite-plus/test";
import type { BrowserContext } from "../../../../../../tests/src/fixtures/editor.js";
import { AddTiptapCommentButton } from "./AddTiptapCommentButton.js";

// Model the optional command supplied by third-party comment providers.
declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    testComments: { addPendingComment: () => ReturnType };
  }
}
const viewProps = {
  formattingToolbar: false,
  linkToolbar: false,
  sideMenu: false,
  slashMenu: false,
};
async function setup(setupEditor: BrowserContext["setupEditor"]) {
  const command = vi.fn(() => true);
  const provider = createExtension(() => ({
    key: "testCommentProvider",
    tiptapExtensions: [
      Extension.create({
        name: "testCommentProvider",
        addCommands() {
          return { addPendingComment: () => () => command() };
        },
      }),
    ],
  }));
  const result = await setupEditor({
    initialContent: [
      { id: "text", type: "paragraph", content: "Before selected after" },
    ],
    props: viewProps,
    extensions: [provider()],
    children: <AddTiptapCommentButton />,
  });
  return { ...result, command };
}

describe("AddTiptapCommentButton", () => {
  describe("unit", () => {
    // TODO: AddTiptapCommentButton does not subscribe to editability changes.
    it.skip("hides after editing is disabled and reappears when enabled", async ({
      setupEditor,
      selectText,
      page,
    }) => {
      const { editor, rerender } = await setup(setupEditor);
      selectText(editor, "selected");
      const button = page.getByRole("button", {
        name: editor.dictionary.formatting_toolbar.comment.tooltip,
        exact: true,
      });
      await expect.element(button).toBeVisible();
      rerender({ editable: false });
      await expect.element(button).not.toBeInTheDocument();
      rerender({ editable: true });
      await expect.element(button).toBeVisible();
    });
    it("hides when the optional command is unavailable", async ({
      setupEditor,
      selectText,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [{ type: "paragraph", content: "Selected" }],
        props: viewProps,
        children: <AddTiptapCommentButton />,
      });
      selectText(editor, "Selected");
      await expect
        .element(
          page.getByRole("button", {
            name: editor.dictionary.formatting_toolbar.comment.tooltip,
            exact: true,
          }),
        )
        .not.toBeInTheDocument();
    });
    it("requires a nonempty selection", async ({
      setupEditor,
      selectText,
      page,
    }) => {
      const { editor } = await setup(setupEditor);
      const button = page.getByRole("button", {
        name: editor.dictionary.formatting_toolbar.comment.tooltip,
        exact: true,
      });
      await expect.element(button).not.toBeInTheDocument();
      selectText(editor, "selected");
      await expect.element(button).toBeVisible();
      editor.setTextCursorPosition("text", "end");
      await expect.element(button).not.toBeInTheDocument();
    });
  });
  describe("integration", () => {
    it("invokes the provider command and preserves the selected content", async ({
      setupEditor,
      selectText,
      page,
    }) => {
      const { editor, command } = await setup(setupEditor);
      selectText(editor, "selected");
      const before = editor.document;
      await page
        .getByRole("button", {
          name: editor.dictionary.formatting_toolbar.comment.tooltip,
          exact: true,
        })
        .click();
      expect(command).toHaveBeenCalledTimes(1);
      expect(editor.getSelectedText()).toBe("selected");
      expect(editor.document).toEqual(before);
    });
  });
  describe("axe", () => {
    it("checks the selected-text action", async ({
      setupEditor,
      selectText,
      page,
      runAxe,
    }) => {
      const { editor } = await setup(setupEditor);
      selectText(editor, "selected");
      const button = page.getByRole("button", {
        name: editor.dictionary.formatting_toolbar.comment.tooltip,
        exact: true,
      });
      await expect.element(button).toBeVisible();
      expect((await runAxe(button)).violations).toEqual([]);
    });
  });
  describe("keyboard", () => {
    it("shows a visible keyboard focus ring", async ({
      setupEditor,
      selectText,
      page,
      pressKey,
      captureFocusOutline,
    }) => {
      const { editor } = await setup(setupEditor);
      editor.focus();
      selectText(editor, "selected");
      const button = page.getByRole("button", {
        name: editor.dictionary.formatting_toolbar.comment.tooltip,
        exact: true,
      });
      await expect.element(button).toBeVisible();
      const compare = captureFocusOutline(button);
      await pressKey("Tab");
      await expect.element(button).toHaveFocus();
      await compare();
    });
    it.for(["Enter", "Space"])(
      "activates with %s and returns focus to the editor",
      async (key, { setupEditor, selectText, page, pressKey }) => {
        const { editor, command } = await setup(setupEditor);
        editor.focus();
        selectText(editor, "selected");
        const button = page.getByRole("button", {
          name: editor.dictionary.formatting_toolbar.comment.tooltip,
          exact: true,
        });
        await pressKey("Tab");
        await expect.element(button).toHaveFocus();
        await pressKey(key);
        expect(command).toHaveBeenCalledTimes(1);
        await expect.element(page.getByRole("textbox")).toHaveFocus();
      },
    );
  });
});
