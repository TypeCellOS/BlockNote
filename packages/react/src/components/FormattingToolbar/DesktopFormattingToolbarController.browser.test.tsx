import { FormattingToolbarExtension } from "@blocknote/core/extensions";
import { describe, expect } from "vite-plus/test";
import { DesktopFormattingToolbarController } from "./DesktopFormattingToolbarController.js";

// Test dismissal without waiting for the popover's closing animation.
const noCloseAnimation = {
  useTransitionStylesProps: { duration: { open: 250, close: 0 } },
  useTransitionStatusProps: { duration: { open: 250, close: 0 } },
};

describe("DesktopFormattingToolbarController", () => {
  describe("unit", () => {
    it("mounts its custom toolbar while the extension requests it and unmounts it on dismissal", async ({
      setupEditor,
      selectText,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [
          { id: "text", type: "paragraph", content: "Selected text" },
        ],
        props: { formattingToolbar: false },
        children: (
          <DesktopFormattingToolbarController
            floatingUIOptions={noCloseAnimation}
            formattingToolbar={() => (
              <div role="toolbar">
                <button>Custom action</button>
              </div>
            )}
          />
        ),
      });
      const extension = editor.getExtension(FormattingToolbarExtension)!;
      const toolbar = page.getByRole("toolbar");
      selectText(editor, "Selected text");
      extension.store.setState(false);
      await expect.element(toolbar).not.toBeInTheDocument();

      extension.store.setState(true);

      await expect
        .element(
          toolbar.getByRole("button", { name: "Custom action", exact: true }),
        )
        .toBeVisible();

      extension.store.setState(false);

      await expect.element(toolbar).not.toBeInTheDocument();
    });
    it("renders its toolbar into the supplied portal", async ({
      setupEditor,
      selectText,
      page,
      onTestFinished,
    }) => {
      const portal = document.createElement("div");
      document.body.append(portal);
      onTestFinished(() => portal.remove());
      const { editor } = await setupEditor({
        initialContent: [
          { id: "text", type: "paragraph", content: "Selected text" },
        ],
        props: { formattingToolbar: false },
        children: (
          <DesktopFormattingToolbarController
            portalElement={portal}
            formattingToolbar={() => (
              <div role="toolbar">
                <button>Custom action</button>
              </div>
            )}
          />
        ),
      });

      selectText(editor, "Selected text");

      await expect.element(page.getByRole("toolbar")).toBeVisible();
      expect(portal.contains(page.getByRole("toolbar").element())).toBe(true);
    });
  });

  describe("integration", () => {
    it("does not show a toolbar while dragging an image block", async ({
      setupEditor,
      blockDrag,
    }) => {
      const { editor, rootNode } = await setupEditor({
        initialContent: [
          { id: "image", type: "image" },
          { id: "target", type: "paragraph", content: "Target" },
        ],
        props: { formattingToolbar: false },
        children: <DesktopFormattingToolbarController />,
      });
      editor.setTextCursorPosition("target");
      editor.focus();
      const editable = editor.domElement!;
      const selector = ".bn-formatting-toolbar";
      expect(rootNode.querySelector(selector)).toBeNull();

      // Observe mounts during the gesture, including a toolbar that disappears on drop.
      let toolbarMounted = false;
      function recordToolbar(records: MutationRecord[]) {
        toolbarMounted ||= records.some((record) =>
          [...record.addedNodes].some(
            (node) =>
              node instanceof Element &&
              (node.matches(selector) || node.querySelector(selector) !== null),
          ),
        );
      }
      const observer = new MutationObserver(recordToolbar);
      observer.observe(rootNode, { childList: true, subtree: true });
      try {
        await blockDrag.move(
          editable.querySelector('[data-id="image"] .bn-block-content')!,
          editable.querySelector('[data-id="target"] .bn-block-content')!,
          false,
        );
        await expect
          .poll(() => editor.document.map(({ id }) => id))
          .toEqual(["target", "image"]);
        recordToolbar(observer.takeRecords());
      } finally {
        observer.disconnect();
      }
      expect(toolbarMounted).toBe(false);
      expect(rootNode.querySelector(selector)).toBeNull();
    });

    it("does not steal editor focus when the default toolbar appears", async ({
      setupEditor,
      selectText,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [{ type: "paragraph", content: "Selected text" }],
        props: { formattingToolbar: false },
        children: <DesktopFormattingToolbarController />,
      });
      const textbox = page.getByRole("textbox");
      await textbox.click();
      const before = editor.document;

      selectText(editor, "Selected text");

      await expect.element(page.getByRole("toolbar")).toBeVisible();
      await expect.element(textbox).toHaveFocus();
      expect(editor.getSelectedText()).toBe("Selected text");
      expect(editor.document).toEqual(before);
    });

    it("dismisses on an outside click without stealing focus from the outside action", async ({
      setupEditor,
      selectText,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [{ type: "paragraph", content: "Selected text" }],
        props: { formattingToolbar: false },
        children: (
          <DesktopFormattingToolbarController
            floatingUIOptions={noCloseAnimation}
          />
        ),
        outside: ({ children }) => (
          <>
            <button>Outside action</button>
            {children}
          </>
        ),
      });
      await page.getByRole("textbox").click();
      selectText(editor, "Selected text");
      await expect.element(page.getByRole("toolbar")).toBeVisible();
      const before = editor.document;

      await page
        .getByRole("button", { name: "Outside action", exact: true })
        .click();

      await expect.element(page.getByRole("toolbar")).not.toBeInTheDocument();
      await expect
        .element(
          page.getByRole("button", { name: "Outside action", exact: true }),
        )
        .toHaveFocus();
      expect(editor.document).toEqual(before);
    });
  });

  describe("keyboard", () => {
    it("tabs from the editor into the toolbar and through its controls", async ({
      setupEditor,
      selectText,
      pressKey,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [{ type: "paragraph", content: "Selected text" }],
        props: { formattingToolbar: false, sideMenu: false },
        children: <DesktopFormattingToolbarController />,
      });
      await page.getByRole("textbox").click();
      selectText(editor, "Selected text");
      const toolbar = page.getByRole("toolbar");
      await expect.element(toolbar).toBeVisible();
      const blockType = toolbar.getByRole("button", {
        name: editor.dictionary.slash_menu.paragraph.title,
        exact: true,
      });
      const bold = toolbar.getByRole("button", {
        name: editor.dictionary.formatting_toolbar.bold.tooltip,
        exact: true,
      });
      const before = editor.document;

      await pressKey("Tab");
      await expect.element(blockType).toHaveFocus();
      await pressKey("Tab");
      await expect.element(bold).toHaveFocus();
      // macOS Safari can skip buttons without an explicit tabindex.
      await expect.element(blockType).toHaveAttribute("tabindex", "0");
      await expect.element(bold).toHaveAttribute("tabindex", "0");
      expect(editor.getSelectedText()).toBe("Selected text");
      expect(editor.document).toEqual(before);
    });

    it("dismisses with Escape and restores editor focus without changing its selection or document", async ({
      setupEditor,
      selectText,
      pressKey,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [
          { id: "text", type: "paragraph", content: "Selected text" },
        ],
        props: { formattingToolbar: false },
        children: (
          <DesktopFormattingToolbarController
            floatingUIOptions={noCloseAnimation}
            formattingToolbar={() => (
              <div role="toolbar">
                <button>Custom action</button>
              </div>
            )}
          />
        ),
      });
      selectText(editor, "Selected text");
      await page
        .getByRole("button", { name: "Custom action", exact: true })
        .click();
      const documentBefore = editor.document;

      await pressKey("Escape");

      expect(editor.getExtension(FormattingToolbarExtension)!.store.state).toBe(
        false,
      );
      await expect.element(page.getByRole("toolbar")).not.toBeInTheDocument();
      await expect.element(page.getByRole("textbox")).toHaveFocus();
      expect(editor.getSelectedText()).toBe("Selected text");
      expect(editor.document).toEqual(documentBefore);
    });
  });
});
