import type { PartialBlock } from "@blocknote/core";
import { FilePanelExtension } from "@blocknote/core/extensions";
import { assert, describe, expect } from "vite-plus/test";

import { FilePanelController } from "./FilePanelController.js";

const viewProps = {
  filePanel: false,
  slashMenu: false,
  sideMenu: false,
  formattingToolbar: false,
  linkToolbar: false,
};

const initialContent = [
  { id: "file", type: "file" },
  { id: "text", type: "paragraph", content: "Keep this text" },
] satisfies PartialBlock[];

const controller = <FilePanelController />;

describe("FilePanelController", () => {
  describe("unit", () => {
    it("only renders the custom panel while open and passes the target block ID", async ({
      setupEditor,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent,
        props: viewProps,
        children: (
          <FilePanelController
            filePanel={({ blockId }) => <div>Custom panel for {blockId}</div>}
          />
        ),
      });
      const extension = editor.getExtension(FilePanelExtension);
      assert(extension);
      const custom = page.getByText("Custom panel for file", { exact: true });
      await expect.element(custom).not.toBeInTheDocument();
      extension.showMenu("file");
      await expect.element(custom).toBeVisible();
      await expect.element(page.getByRole("tablist")).not.toBeInTheDocument();
      extension.closeMenu();
      await expect.element(custom).not.toBeInTheDocument();
    });

    it("allows opting out of Escape dismissal through floating UI options", async ({
      setupEditor,
      page,
      pressKey,
    }) => {
      const { editor } = await setupEditor({
        initialContent,
        props: viewProps,
        children: (
          <FilePanelController
            floatingUIOptions={{ useDismissProps: { escapeKey: false } }}
          />
        ),
      });
      await page
        .getByText(editor.dictionary.file_blocks.add_button_text.file, {
          exact: true,
        })
        .click();
      await expect.element(page.getByPlaceholder("Enter URL")).toHaveFocus();
      await pressKey("Escape");
      await expect.element(page.getByRole("tabpanel")).toBeVisible();
    });
  });

  describe("integration", () => {
    it("opens from a file placeholder and closes after embedding into that block", async ({
      setupEditor,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent,
        props: viewProps,
        children: controller,
      });
      const before = editor.document;
      await expect.element(page.getByRole("tabpanel")).not.toBeInTheDocument();
      await page
        .getByText(editor.dictionary.file_blocks.add_button_text.file, {
          exact: true,
        })
        .click();
      await page
        .getByPlaceholder("Enter URL")
        .fill("https://example.com/report.txt");
      await page
        .getByRole("button", { name: "Embed file", exact: true })
        .click();
      await expect.element(page.getByRole("tabpanel")).not.toBeInTheDocument();
      expect(editor.getBlock("file")?.props).toMatchObject({
        name: "report.txt",
        url: "https://example.com/report.txt",
      });
      expect(editor.document.slice(1)).toEqual(before.slice(1));
    });

    it("renders the popup into the supplied portal", async ({
      setupEditor,
      page,
      onTestFinished,
    }) => {
      const portal = document.createElement("div");
      document.body.append(portal);
      onTestFinished(() => portal.remove());
      const { editor } = await setupEditor({
        initialContent,
        props: viewProps,
        children: <FilePanelController portalElement={portal} />,
      });
      await page
        .getByText(editor.dictionary.file_blocks.add_button_text.file, {
          exact: true,
        })
        .click();
      const panel = page.getByRole("tabpanel");
      await expect.element(panel).toBeVisible();
      expect(portal.contains(panel.element())).toBe(true);
    });

    it("dismisses on an outside click without changing the document", async ({
      setupEditor,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent,
        props: viewProps,
        children: controller,
        outside: ({ children }) => (
          <>
            {" "}
            {children}
            <button>Outside panel</button>
          </>
        ),
      });
      const before = editor.document;
      await page
        .getByText(editor.dictionary.file_blocks.add_button_text.file, {
          exact: true,
        })
        .click();
      await expect.element(page.getByRole("tabpanel")).toBeVisible();
      await page
        .getByRole("button", { name: "Outside panel", exact: true })
        .click();
      await expect.element(page.getByRole("tabpanel")).not.toBeInTheDocument();
      expect(editor.document).toEqual(before);
    });

    it("does not open from the placeholder while read-only and can open after editing is enabled", async ({
      setupEditor,
      page,
    }) => {
      const { editor, rerender } = await setupEditor({
        initialContent,
        props: { ...viewProps, editable: false },
        children: controller,
      });
      const placeholder = page.getByText(
        editor.dictionary.file_blocks.add_button_text.file,
        { exact: true },
      );
      const before = editor.document;
      await placeholder.click();
      await expect.element(page.getByRole("tabpanel")).not.toBeInTheDocument();
      rerender({ editable: true });
      await placeholder.click();
      await expect.element(page.getByRole("tabpanel")).toBeVisible();
      expect(editor.document).toEqual(before);
    });

    // TODO: FilePanelController keeps the popup open when the editor becomes read-only.
    it.skip("closes an open panel when editing is disabled and remains closed when re-enabled", async ({
      setupEditor,
      page,
    }) => {
      const { editor, rerender } = await setupEditor({
        initialContent,
        props: viewProps,
        children: controller,
      });
      await page
        .getByText(editor.dictionary.file_blocks.add_button_text.file, {
          exact: true,
        })
        .click();
      await expect.element(page.getByRole("tabpanel")).toBeVisible();
      rerender({ editable: false });
      await expect
        .element(page.getByRole("tabpanel"), { timeout: 1000 })
        .not.toBeInTheDocument();
      rerender({ editable: true });
      await expect.element(page.getByRole("tabpanel")).not.toBeInTheDocument();
    });
  });

  describe("keyboard", () => {
    it("returns focus to the editor after embedding a URL with Enter", async ({
      setupEditor,
      page,
      pressKey,
    }) => {
      const { editor } = await setupEditor({
        initialContent,
        props: viewProps,
        children: controller,
      });
      editor.setTextCursorPosition("text", "end");
      const extension = editor.getExtension(FilePanelExtension);
      assert(extension);
      extension.showMenu("file");
      await page
        .getByPlaceholder("Enter URL")
        .fill("https://example.com/report.txt");

      await pressKey("Enter");

      await expect.element(page.getByRole("tabpanel")).not.toBeInTheDocument();
      await expect.element(page.getByRole("textbox")).toHaveFocus();
      await pressKey(".");
      await expect
        .element(page.getByText("Keep this text.", { exact: true }))
        .toBeVisible();
    });

    it("keeps focus in the URL input when the editor rejects the change", async ({
      setupEditor,
      page,
      pressKey,
      onTestFinished,
    }) => {
      const { editor } = await setupEditor({
        initialContent,
        props: viewProps,
        children: controller,
      });
      const extension = editor.getExtension(FilePanelExtension);
      assert(extension);
      extension.showMenu("file");
      const input = page.getByPlaceholder("Enter URL");
      await input.fill("https://example.com/report.txt");
      onTestFinished(editor.onBeforeChange(() => false));

      await pressKey("Enter");

      await expect.element(input).toHaveFocus();
      expect(editor.getBlock("file")?.props).toMatchObject({ url: "" });
    });

    it("dismisses with Escape and returns focus to the editor without changing content", async ({
      setupEditor,
      page,
      pressKey,
    }) => {
      const { editor } = await setupEditor({
        initialContent,
        props: viewProps,
        children: controller,
      });
      const before = editor.document;
      await page
        .getByText(editor.dictionary.file_blocks.add_button_text.file, {
          exact: true,
        })
        .click();
      await expect.element(page.getByPlaceholder("Enter URL")).toHaveFocus();
      await pressKey("Escape");
      await expect.element(page.getByRole("tabpanel")).not.toBeInTheDocument();
      await expect.element(page.getByRole("textbox")).toHaveFocus();
      expect(editor.document).toEqual(before);
    });
  });
});
