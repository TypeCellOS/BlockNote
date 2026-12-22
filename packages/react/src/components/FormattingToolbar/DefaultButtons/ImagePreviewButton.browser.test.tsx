import type { PartialBlock } from "@blocknote/core";
import { describe, expect, vi } from "vite-plus/test";
import type { BrowserContext } from "../../../../../../tests/src/fixtures/editor.js";
import { ImagePreviewButton } from "./ImagePreviewButton.js";

const viewProps = {
  formattingToolbar: false,
  linkToolbar: false,
  sideMenu: false,
  slashMenu: false,
  filePanel: false,
};
const initialContent = [
  { id: "before", type: "paragraph", content: "Before" },
  {
    id: "image",
    type: "image",
    props: { name: "Blue square", url: "/image.svg" },
  },
  { id: "after", type: "paragraph", content: "After" },
] satisfies PartialBlock[];

async function setup(
  { setupEditor, page }: Pick<BrowserContext, "setupEditor" | "page">,
  options: {
    editable?: boolean;
    resolveFileUrl?: (url: string) => Promise<string>;
  } = {},
) {
  const result = await setupEditor({
    initialContent,
    props: { ...viewProps, editable: options.editable ?? true },
    resolveFileUrl: options.resolveFileUrl,
    children: <ImagePreviewButton />,
  });
  result.editor.setTextCursorPosition("image");

  const button = page.getByRole("button", {
    name: "Expand image",
    exact: true,
  });
  const dialog = page.getByRole("dialog", {
    name: "Expand image",
    exact: true,
  });
  const toolbar = dialog.getByRole("toolbar", {
    name: "Expand image",
    exact: true,
  });
  const image = dialog.getByRole("img", { name: "Blue square", exact: true });
  const previewImage = page.getByRole("img", {
    name: "Blue square",
    exact: true,
  });
  const surface = dialog.getByRole("button").filter({ has: previewImage });
  return { ...result, button, dialog, toolbar, image, surface };
}

describe("ImagePreviewButton", () => {
  describe("unit", () => {
    it("requires a single selected image with a non-blank URL", async ({
      setupEditor,
      page,
    }) => {
      const { editor, button } = await setup({ setupEditor, page });
      await expect.element(button).toBeVisible();
      editor.setTextCursorPosition("after");
      await expect.element(button).not.toBeInTheDocument();
      editor.setSelection("before", "after");
      await expect.element(button).not.toBeInTheDocument();

      editor.insertBlocks(
        [{ id: "file", type: "file", props: { url: "/example.txt" } }],
        "after",
        "after",
      );
      editor.setTextCursorPosition("file");
      await expect.element(button).not.toBeInTheDocument();
      editor.setTextCursorPosition("image");
      await expect.element(button).toBeVisible();
      editor.updateBlock("image", { type: "image", props: { url: "   " } });
      await expect.element(button).not.toBeInTheDocument();
      editor.updateBlock("image", {
        type: "image",
        props: { url: "/image.svg" },
      });
      await expect.element(button).toBeVisible();
    });

    it("keeps the preview available through read-only transitions", async ({
      setupEditor,
      page,
    }) => {
      const { rerender, button, image } = await setup(
        { setupEditor, page },
        { editable: false },
      );
      await expect.element(button).toBeVisible();
      rerender({ editable: true });
      await expect.element(button).toBeVisible();
      rerender({ editable: false });
      await button.click();
      await expect.element(image).toBeVisible();
    });
    it("toggles zoom on image clicks and resets it after closing", async ({
      setupEditor,
      page,
    }) => {
      const { editor, button, dialog, toolbar, image, surface } = await setup({
        setupEditor,
        page,
      });
      const before = editor.document;
      await button.click();
      await expect.element(image).toHaveAttribute("src", "/image.svg");
      await expect.element(image).toBeVisible();
      await expect.element(image).toHaveProperty("naturalWidth", 100);
      const originalWidth = image.element().getBoundingClientRect().width;
      const zoom = toolbar.getByRole("status");
      await expect.element(zoom).toHaveTextContent("100%");
      await expect.element(surface).toHaveAccessibleName("Zoom in");
      await image.click();
      await expect.element(zoom).toHaveTextContent("150%");
      await expect.element(surface).toHaveAccessibleName("Zoom out");
      await expect
        .poll(() => image.element().getBoundingClientRect().width)
        .toBeCloseTo(originalWidth * 1.5);
      await image.click();
      await expect.element(zoom).toHaveTextContent("100%");
      await expect
        .poll(() => image.element().getBoundingClientRect().width)
        .toBeCloseTo(originalWidth);

      await toolbar.getByRole("button", { name: "Zoom in" }).click();
      await expect.element(zoom).toHaveTextContent("150%");
      await toolbar.getByRole("button", { name: "Close" }).click();
      await expect.element(dialog).not.toBeInTheDocument();
      await expect.element(page.getByRole("textbox")).toHaveFocus();
      await button.click();
      await expect.element(zoom).toHaveTextContent("100%");
      expect(editor.document).toEqual(before);
    });

    it("steps between 50% and 300% and moves focus off disabled controls", async ({
      setupEditor,
      page,
    }) => {
      const { button, toolbar, surface } = await setup({ setupEditor, page });
      await button.click();
      const zoomOut = toolbar.getByRole("button", { name: "Zoom out" });
      const zoomIn = toolbar.getByRole("button", { name: "Zoom in" });
      const zoom = toolbar.getByRole("status");
      await zoomOut.click();
      await expect.element(zoom).toHaveTextContent("50%");
      await expect.element(zoomOut).toBeDisabled();
      await expect.element(surface).toHaveFocus();
      for (const percent of [100, 150, 200, 250, 300]) {
        await zoomIn.click();
        await expect.element(zoom).toHaveTextContent(`${percent}%`);
      }
      await expect.element(zoomIn).toBeDisabled();
      await expect.element(surface).toHaveFocus();
      await zoomOut.click();
      await expect.element(zoom).toHaveTextContent("250%");
      await expect.element(zoomIn).toBeEnabled();
    });

    it("dismisses the preview when clicking the background", async ({
      setupEditor,
      page,
    }) => {
      const { button, dialog, image } = await setup({ setupEditor, page });
      await button.click();
      await expect.element(image).toBeVisible();
      await dialog.click({ position: { x: 10, y: 10 } });
      await expect.element(dialog).not.toBeInTheDocument();
      await expect.element(page.getByRole("textbox")).toHaveFocus();
    });
  });

  describe("integration", () => {
    it("displays and downloads the resolved image without changing the document", async ({
      setupEditor,
      page,
      onTestFinished,
    }) => {
      const open = vi.spyOn(window, "open").mockReturnValue(null);
      onTestFinished(() => open.mockRestore());
      const resolved = new URL("/image.svg?resolved", window.location.href)
        .href;
      const pending = Promise.withResolvers<string>();
      const { editor, button, dialog, toolbar, image } = await setup(
        { setupEditor, page },
        {
          resolveFileUrl: (url) =>
            url === "/image.svg" ? pending.promise : Promise.resolve(url),
        },
      );
      const before = editor.document;
      await button.click();
      const download = toolbar.getByRole("button", { name: "Download image" });
      await expect.element(download).toBeDisabled();
      await expect.element(image).not.toHaveAttribute("src");
      pending.resolve(resolved);
      await expect.element(image).toHaveAttribute("src", resolved);
      await expect.element(download).toBeEnabled();
      await download.click();
      expect(open.mock.calls).toEqual([[resolved]]);
      await expect.element(dialog).toBeVisible();
      expect(editor.document).toEqual(before);
    });
  });

  describe("aria", () => {
    it("names the modal, image and preview controls", async ({
      setupEditor,
      page,
    }) => {
      const { button, dialog, toolbar, image } = await setup({
        setupEditor,
        page,
      });
      await expect.element(button).toHaveAccessibleName("Expand image");
      await button.click();
      await expect.element(dialog).toHaveAttribute("aria-modal", "true");
      await expect.element(image).toBeVisible();
      await expect.element(toolbar).toBeVisible();
      for (const name of ["Zoom out", "Zoom in", "Download image", "Close"]) {
        await expect
          .element(toolbar.getByRole("button", { name, exact: true }))
          .toBeVisible();
      }
    });
  });

  describe("axe", () => {
    it("checks the control and open modal", async ({
      setupEditor,
      page,
      runAxe,
    }) => {
      const { button, dialog } = await setup({ setupEditor, page });
      await expect.element(button).toBeVisible();
      expect((await runAxe(button)).violations).toEqual([]);
      await button.click();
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
      const { editor, button } = await setup({ setupEditor, page });
      editor.focus();
      await expect.element(button).toBeVisible();
      const compare = captureFocusOutline(button);
      await pressKey("Tab");
      await expect.element(button).toHaveFocus();
      await compare();
    });

    it.for(["Enter", "Space"])(
      "opens with %s and restores editor focus on Escape",
      async (key, { setupEditor, page, pressKey }) => {
        const { editor, button, dialog, surface } = await setup({
          setupEditor,
          page,
        });
        editor.focus();
        await expect.element(button).toBeVisible();
        await pressKey("Tab");
        await expect.element(button).toHaveFocus();
        await pressKey(key);
        await expect.element(surface).toHaveFocus();
        await pressKey("Escape");
        await expect.element(dialog).not.toBeInTheDocument();
        await expect.element(page.getByRole("textbox")).toHaveFocus();
      },
    );

    it("opens from the selected image with Space and closes with Space without editing", async ({
      setupEditor,
      page,
      pressKey,
    }) => {
      const { editor, button, dialog, surface } = await setup({
        setupEditor,
        page,
      });
      const before = editor.document;
      editor.focus();
      await expect.element(button).toBeVisible();
      await pressKey("Space");
      await expect.element(surface).toHaveFocus();
      await pressKey("Space");
      await expect.element(dialog).not.toBeInTheDocument();
      await expect.element(page.getByRole("textbox")).toHaveFocus();
      expect(editor.document).toEqual(before);
    });

    it("keeps keyboard focus visible and inside the preview", async ({
      setupEditor,
      page,
      pressKey,
      captureFocusOutline,
    }) => {
      const { button, surface, toolbar } = await setup({ setupEditor, page });
      await button.click();
      await expect.element(surface).toHaveFocus();
      for (const name of ["Zoom out", "Zoom in", "Download image", "Close"]) {
        const control = toolbar.getByRole("button", { name, exact: true });
        const compare = captureFocusOutline(control);
        await pressKey("Tab");
        await expect.element(control).toHaveFocus();
        await compare();
      }
      const compareSurface = captureFocusOutline(surface);
      await pressKey("Tab");
      await expect.element(surface).toHaveFocus();
      await compareSurface();
      await pressKey("Shift+Tab");
      await expect
        .element(toolbar.getByRole("button", { name: "Close" }))
        .toHaveFocus();
    });
  });
});
