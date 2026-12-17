import type { PartialBlock } from "@blocknote/core";
import { describe, expect } from "vite-plus/test";
import type { BrowserContext } from "../../../../../../tests/src/fixtures/editor.js";
import { FileCaptionButton } from "./FileCaptionButton.js";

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
    children: <FileCaptionButton />,
  });
  result.editor.setTextCursorPosition("file");
  return result;
}

describe("FileCaptionButton", () => {
  describe("unit", () => {
    it("requires a single supported block", async ({ setupEditor, page }) => {
      const { editor } = await setup(setupEditor);
      const button = page.getByRole("button", {
        name: "Edit caption",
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
        children: <FileCaptionButton />,
      });
      editor.setTextCursorPosition("file");
      const button = page.getByRole("button", {
        name: "Edit caption",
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
    it("updates the selected block as text changes without changing other content", async ({
      setupEditor,
      page,
    }) => {
      const { editor } = await setup(setupEditor);
      const before = editor.document;
      await page
        .getByRole("button", { name: "Edit caption", exact: true })
        .click();
      const input = page.getByPlaceholder("Edit caption");
      await expect.element(input).toHaveValue("Original caption");
      await input.fill("Updated");
      await expect
        .poll(() => editor.getBlock("file")?.props)
        .toMatchObject({ caption: "Updated" });
      expect(editor.document).toEqual([
        { ...before[0], props: { ...before[0].props, caption: "Updated" } },
        ...before.slice(1),
      ]);
    });
  });
  describe("aria", () => {
    it("connects the named trigger to its popup", async ({
      setupEditor,
      page,
    }) => {
      await setup(setupEditor);
      const button = page.getByRole("button", {
        name: "Edit caption",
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
        name: "Edit caption",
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
    it("submits with Enter and returns focus to the editor", async ({
      setupEditor,
      page,
      pressKey,
    }) => {
      await setup(setupEditor);
      await page
        .getByRole("button", { name: "Edit caption", exact: true })
        .click();
      await expect.element(page.getByPlaceholder("Edit caption")).toHaveFocus();
      await pressKey("Enter");
      await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
      await expect.element(page.getByRole("textbox")).toHaveFocus();
    });

    // TODO: Mantine form-popover inputs lack a replacement for their removed focus border.
    it.skip("shows visible keyboard focus on the input", async ({
      setupEditor,
      page,
      pressKey,
      captureFocusOutline,
    }) => {
      await setup(setupEditor);
      const button = page.getByRole("button", {
        name: "Edit caption",
        exact: true,
      });
      await button.click();
      const input = page.getByPlaceholder("Edit caption");
      await expect.element(input).toHaveFocus();
      button.element().focus();
      const compare = captureFocusOutline(input);
      await pressKey("Tab");
      await expect.element(input).toHaveFocus();
      await compare();
    });

    it("shows a visible keyboard focus ring", async ({
      setupEditor,
      page,
      pressKey,
      captureFocusOutline,
    }) => {
      const { editor } = await setup(setupEditor);
      editor.focus();
      const button = page.getByRole("button", {
        name: "Edit caption",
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
          name: "Edit caption",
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
