import type { PartialBlock } from "@blocknote/core";
import { describe, expect, vi } from "vite-plus/test";
import type { BrowserContext } from "../../../../../../tests/src/fixtures/editor.js";
import { FileDownloadButton } from "./FileDownloadButton.js";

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
    children: <FileDownloadButton />,
  });
  result.editor.setTextCursorPosition("file");
  return result;
}

describe("FileDownloadButton", () => {
  describe("unit", () => {
    it("requires a single supported block", async ({ setupEditor, page }) => {
      const { editor } = await setup(setupEditor);
      const button = page.getByRole("button", {
        name: "Download file",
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
        children: <FileDownloadButton />,
      });
      editor.setTextCursorPosition("file");
      const button = page.getByRole("button", {
        name: "Download file",
        exact: true,
      });
      await expect.element(button).toBeVisible();
      rerender({ editable: true });
      await expect.element(button).toBeVisible();
      rerender({ editable: false });
      await expect.element(button).toBeVisible();
    });
  });
  describe("integration", () => {
    it.for([false, true])(
      "downloads the sanitized URL with a resolver: %s",
      async (resolve, { setupEditor, page, onTestFinished }) => {
        const open = vi.spyOn(window, "open").mockReturnValue(null);
        onTestFinished(() => open.mockRestore());
        const resolver = vi.fn(async () => "https://example.com/download.txt");
        const { editor } = await setupEditor({
          initialContent: [
            {
              id: "file",
              type: "file",
              props: { url: "https://example.com/original.txt" },
            },
          ],
          props: viewProps,
          children: <FileDownloadButton />,
          ...(resolve ? { resolveFileUrl: resolver } : {}),
        });
        editor.setTextCursorPosition("file");
        const before = editor.document;
        await page
          .getByRole("button", { name: "Download file", exact: true })
          .click();
        await expect
          .poll(() => open.mock.calls)
          .toEqual([
            [
              resolve
                ? "https://example.com/download.txt"
                : "https://example.com/original.txt",
            ],
          ]);
        if (resolve) {
          expect(resolver).toHaveBeenCalledWith(
            "https://example.com/original.txt",
          );
        }
        expect(editor.document).toEqual(before);
      },
    );
    it("sanitizes an unsafe resolved destination", async ({
      setupEditor,
      page,
      onTestFinished,
    }) => {
      const open = vi.spyOn(window, "open").mockReturnValue(null);
      onTestFinished(() => open.mockRestore());
      const { editor } = await setupEditor({
        initialContent,
        props: viewProps,
        children: <FileDownloadButton />,
        resolveFileUrl: async () => "javascript:alert(1)",
      });
      editor.setTextCursorPosition("file");
      await page
        .getByRole("button", { name: "Download file", exact: true })
        .click();
      await expect.poll(() => open.mock.calls).toEqual([["#"]]);
    });
  });
  describe("aria", () => {
    it("exposes its accessible name", async ({ setupEditor, page }) => {
      await setup(setupEditor);
      await expect
        .element(
          page.getByRole("button", { name: "Download file", exact: true }),
        )
        .toHaveAccessibleName("Download file");
    });
  });
  describe("axe", () => {
    it("checks the control", async ({ setupEditor, page, runAxe }) => {
      await setup(setupEditor);
      const button = page.getByRole("button", {
        name: "Download file",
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
        name: "Download file",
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
      async (key, { setupEditor, page, pressKey, onTestFinished }) => {
        const open = vi.spyOn(window, "open").mockReturnValue(null);
        onTestFinished(() => open.mockRestore());
        const { editor } = await setup(setupEditor);
        editor.focus();
        const button = page.getByRole("button", {
          name: "Download file",
          exact: true,
        });
        await expect.element(button).toBeVisible();
        await pressKey("Tab");
        await expect.element(button).toHaveFocus();
        await pressKey(key);
        expect(open).toHaveBeenCalledTimes(1);
      },
    );
  });
});
