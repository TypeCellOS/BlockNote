import type { PartialBlock } from "@blocknote/core";
import { describe, expect } from "vite-plus/test";
import type { BrowserContext } from "../../../../../../tests/src/fixtures/editor.js";
import { FileDeleteButton } from "./FileDeleteButton.js";

const viewProps = {
  formattingToolbar: false,
  linkToolbar: false,
  sideMenu: false,
  slashMenu: false,
  filePanel: false,
};
const initialContent = [
  {
    id: "file",
    type: "file",
    props: { name: "Original", caption: "Original caption", url: "" },
  },
  { id: "text", type: "paragraph", content: "Keep this text" },
] satisfies PartialBlock[];
async function setup(setupEditor: BrowserContext["setupEditor"]) {
  const result = await setupEditor({
    initialContent,
    props: viewProps,
    children: <FileDeleteButton />,
  });
  result.editor.setTextCursorPosition("file");
  return result;
}

describe("FileDeleteButton", () => {
  describe("unit", () => {
    it("requires a single supported block", async ({ setupEditor, page }) => {
      const { editor } = await setup(setupEditor);
      const button = page.getByRole("button", {
        name: "Delete file",
        exact: true,
      });
      await expect.element(button).toBeVisible();
      editor.setTextCursorPosition("text");
      await expect.element(button).not.toBeInTheDocument();
      editor.insertBlocks(
        [{ id: "before", type: "paragraph", content: "Before" }],
        "file",
        "before",
      );
      editor.setSelection("before", "text");
      await expect.element(button).not.toBeInTheDocument();
      editor.setTextCursorPosition("file");
      await expect.element(button).toBeVisible();
    });
    it("responds to read-only transitions", async ({ setupEditor, page }) => {
      const { editor, rerender } = await setupEditor({
        initialContent,
        props: { ...viewProps, editable: false },
        children: <FileDeleteButton />,
      });
      editor.setTextCursorPosition("file");
      const button = page.getByRole("button", {
        name: "Delete file",
        exact: true,
      });
      await expect.element(button).not.toBeInTheDocument();
      rerender({ editable: true });
      await expect.element(button).toBeVisible();
      rerender({ editable: false });
      await expect.element(button).not.toBeInTheDocument();
    });
  });
  describe("integration", () => {
    it("removes only the selected file", async ({ setupEditor, page }) => {
      const { editor } = await setup(setupEditor);
      const before = editor.document;
      await page
        .getByRole("button", { name: "Delete file", exact: true })
        .click();
      expect(editor.document).toEqual(before.slice(1));
    });
  });
  describe("aria", () => {
    it("exposes its accessible name", async ({ setupEditor, page }) => {
      await setup(setupEditor);
      await expect
        .element(page.getByRole("button", { name: "Delete file", exact: true }))
        .toHaveAccessibleName("Delete file");
    });
  });
  describe("axe", () => {
    it("checks the control", async ({ setupEditor, page, runAxe }) => {
      await setup(setupEditor);
      const button = page.getByRole("button", {
        name: "Delete file",
        exact: true,
      });
      await expect.element(button).toBeVisible();
      expect((await runAxe(button)).violations).toEqual([]);
    });
  });
  describe("keyboard", () => {
    it("shows a visible keyboard focus ring", async ({
      setupEditor,
      page,
      pressKey,
      captureFocusOutline,
    }) => {
      const { editor } = await setup(setupEditor);
      editor.focus();
      const button = page.getByRole("button", {
        name: "Delete file",
        exact: true,
      });
      await expect.element(button).toBeVisible();
      const compare = captureFocusOutline(button);
      await pressKey("Tab");
      await expect.element(button).toHaveFocus();
      await compare();
    });
    it.for(["Enter", "Space"])(
      "activates with %s",
      async (key, { setupEditor, page, pressKey }) => {
        const { editor } = await setup(setupEditor);
        editor.focus();
        const button = page.getByRole("button", {
          name: "Delete file",
          exact: true,
        });
        await expect.element(button).toBeVisible();
        await pressKey("Tab");
        await expect.element(button).toHaveFocus();
        await pressKey(key);
        await expect.element(page.getByRole("textbox")).toHaveFocus();
      },
    );
  });
});
