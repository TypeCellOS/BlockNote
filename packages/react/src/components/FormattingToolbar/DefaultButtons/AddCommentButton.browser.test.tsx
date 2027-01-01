import {
  CommentsExtension,
  DefaultThreadStoreAuth,
} from "@blocknote/core/comments";
import { YjsThreadStore } from "../../../../../core/src/y/comments/YjsThreadStore.js";
import { FormattingToolbarExtension } from "@blocknote/core/extensions";
import * as Y from "@y/y";
import { assert, describe, expect, type TestContext } from "vite-plus/test";
import type { BrowserContext } from "../../../../../../tests/src/fixtures/editor.js";
import { AddCommentButton } from "./AddCommentButton.js";
const viewProps = {
  formattingToolbar: false,
  linkToolbar: false,
  sideMenu: false,
  slashMenu: false,
  comments: false,
};
async function setup({
  setupEditor,
  onTestFinished,
}: Pick<BrowserContext, "setupEditor"> & Pick<TestContext, "onTestFinished">) {
  const doc = new Y.Doc();
  onTestFinished(() => doc.destroy());
  const threadStore = new YjsThreadStore(
    "author",
    doc.get("threads"),
    new DefaultThreadStoreAuth("author", "editor"),
  );
  return setupEditor({
    initialContent: [
      { id: "text", type: "paragraph", content: "Before selected after" },
    ],
    props: viewProps,
    extensions: [
      CommentsExtension({ threadStore, resolveUsers: async () => [] }),
    ],
    children: <AddCommentButton />,
  });
}
describe("AddCommentButton", () => {
  describe("unit", () => {
    it("hides without a comments extension", async ({
      setupEditor,
      selectText,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [{ type: "paragraph", content: "Selected" }],
        props: viewProps,
        children: <AddCommentButton />,
      });
      selectText(editor, "Selected");
      await expect
        .element(page.getByRole("button", { name: "Add comment", exact: true }))
        .not.toBeInTheDocument();
    });
    it("requires a nonempty selection", async ({
      setupEditor,
      onTestFinished,
      selectText,
      page,
    }) => {
      const { editor } = await setup({ setupEditor, onTestFinished });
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
    it("starts a pending comment and hides the formatting toolbar", async ({
      setupEditor,
      onTestFinished,
      selectText,
      page,
    }) => {
      const { editor } = await setup({ setupEditor, onTestFinished });
      editor.focus();
      selectText(editor, "selected");
      const before = editor.document;
      const comments = editor.getExtension(CommentsExtension);
      const toolbar = editor.getExtension(FormattingToolbarExtension);
      assert(comments);
      assert(toolbar);
      toolbar.store.setState(true);
      const button = page.getByRole("button", {
        name: editor.dictionary.formatting_toolbar.comment.tooltip,
        exact: true,
      });
      await expect.element(button).toBeVisible();
      await button.click();
      expect(comments.store.state.pendingComment).toBe(true);
      expect(toolbar.store.state).toBe(false);
      expect(editor.getSelectedText()).toBe("selected");
      expect(editor.document).toEqual(before);
    });
  });
  describe("axe", () => {
    it("checks the selected-text action", async ({
      setupEditor,
      onTestFinished,
      selectText,
      page,
      runAxe,
    }) => {
      const { editor } = await setup({ setupEditor, onTestFinished });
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
      onTestFinished,
      selectText,
      page,
      pressKey,
      captureFocusOutline,
    }) => {
      const { editor } = await setup({ setupEditor, onTestFinished });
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
      async (
        key,
        { setupEditor, onTestFinished, selectText, page, pressKey },
      ) => {
        const { editor } = await setup({ setupEditor, onTestFinished });
        editor.focus();
        selectText(editor, "selected");
        const button = page.getByRole("button", {
          name: editor.dictionary.formatting_toolbar.comment.tooltip,
          exact: true,
        });
        await pressKey("Tab");
        await expect.element(button).toHaveFocus();
        await pressKey(key);
        expect(
          editor.getExtension(CommentsExtension)?.store.state.pendingComment,
        ).toBe(true);
        await expect.element(page.getByRole("textbox")).toHaveFocus();
      },
    );
  });
});
