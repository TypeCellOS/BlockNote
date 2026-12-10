import type { PartialBlock } from "@blocknote/core";
import { assert, describe, expect, vi } from "vite-plus/test";
import type { BrowserContext } from "../../../../../../tests/src/fixtures/editor.js";
import { FileReplaceButton } from "./FileReplaceButton.js";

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
    children: <FileReplaceButton />,
  });
  result.editor.setTextCursorPosition("file");
  return result;
}

describe("FileReplaceButton", () => {
  describe("unit", () => {
    it("requires a single supported block", async ({ setupEditor, page }) => {
      const { editor } = await setup(setupEditor);
      const button = page.getByRole("button", {
        name: "Replace file",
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
        children: <FileReplaceButton />,
      });
      editor.setTextCursorPosition("file");
      const button = page.getByRole("button", {
        name: "Replace file",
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
    it("uploads a replacement for the selected block", async ({
      setupEditor,
      page,
      userEvent,
    }) => {
      const uploadFile = vi.fn(async () => "https://example.com/new.txt");
      const { editor } = await setupEditor({
        initialContent,
        uploadFile,
        props: viewProps,
        children: <FileReplaceButton />,
      });
      editor.setTextCursorPosition("file");
      const before = editor.document;
      await page
        .getByRole("button", { name: "Replace file", exact: true })
        .click();
      await expect
        .element(page.getByRole("button", { name: "Upload file", exact: true }))
        .toHaveFocus();
      const input =
        document.querySelector<HTMLInputElement>('input[type="file"]');
      assert(input);
      await userEvent.upload(
        input,
        new File(["new"], "new.txt", { type: "text/plain" }),
      );
      expect(uploadFile).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ name: "new.txt" }),
        "file",
      );
      await expect
        .poll(() => editor.getBlock("file")?.props)
        .toMatchObject({ name: "new.txt", url: "https://example.com/new.txt" });
      expect(editor.document.slice(1)).toEqual(before.slice(1));
    });

    it("embeds a replacement into the selected file and preserves other blocks", async ({
      setupEditor,
      page,
    }) => {
      const { editor } = await setup(setupEditor);
      const before = editor.document;
      await page
        .getByRole("button", { name: "Replace file", exact: true })
        .click();
      await page
        .getByPlaceholder("Enter URL")
        .fill("https://example.com/replacement.txt");
      await page
        .getByRole("button", { name: "Embed file", exact: true })
        .click();
      expect(editor.getBlock("file")?.props).toMatchObject({
        url: "https://example.com/replacement.txt",
        name: "replacement.txt",
      });
      expect(editor.document.slice(1)).toEqual(before.slice(1));
    });
  });
  describe("aria", () => {
    it("connects the named trigger to its popup", async ({
      setupEditor,
      page,
    }) => {
      await setup(setupEditor);
      const button = page.getByRole("button", {
        name: "Replace file",
        exact: true,
      });
      await expect.element(button).toHaveAttribute("aria-expanded", "false");
      await button.click();
      const dialog = page.getByRole("dialog");
      await expect.element(dialog).toBeVisible();
      await expect.element(button).toHaveAttribute("aria-expanded", "true");
      await expect
        .element(button)
        .toHaveAttribute("aria-controls", dialog.element().id);
      await expect
        .element(dialog)
        .toHaveAttribute("aria-labelledby", button.element().id);
    });
  });
  describe("axe", () => {
    it("checks the control and open popup", async ({
      setupEditor,
      page,
      runAxe,
    }) => {
      await setup(setupEditor);
      const button = page.getByRole("button", {
        name: "Replace file",
        exact: true,
      });
      await expect.element(button).toBeVisible();
      expect((await runAxe(button)).violations).toEqual([]);
      await button.click();
      const dialog = page.getByRole("dialog");
      await expect.element(dialog).toBeVisible();
      expect((await runAxe(dialog)).violations).toEqual([]);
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
        name: "Replace file",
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
          name: "Replace file",
          exact: true,
        });
        await expect.element(button).toBeVisible();
        await pressKey("Tab");
        await expect.element(button).toHaveFocus();
        await pressKey(key);
        await expect
          .element(page.getByRole("dialog").getByRole("textbox"))
          .toHaveFocus();
        await pressKey("Escape");
        await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
      },
    );
  });
});
