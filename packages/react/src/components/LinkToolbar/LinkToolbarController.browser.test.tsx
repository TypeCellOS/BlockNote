import type { PartialBlock } from "@blocknote/core";
import { LinkToolbarExtension } from "@blocknote/core/extensions";
import { assert, describe, expect } from "vite-plus/test";

import { LinkToolbarController } from "./LinkToolbarController.js";

const viewProps = {
  formattingToolbar: false,
  linkToolbar: false,
  sideMenu: false,
  slashMenu: false,
};
const initialContent = [
  {
    id: "text",
    type: "paragraph",
    content: [
      { type: "text", text: "Before ", styles: {} },
      { type: "link", href: "https://example.com", content: "Linked text" },
      { type: "text", text: " after ", styles: {} },
      { type: "link", href: "https://other.example", content: "Other link" },
    ],
  },
  { id: "plain", type: "paragraph", content: "Plain text" },
] satisfies PartialBlock[];

// Hover timing and transition animation are incidental to these interactions.
const floatingUIOptions = {
  useHoverProps: { delay: 0 },
  useTransitionStatusProps: { duration: 0 },
  useTransitionStylesProps: { duration: 0 },
};
const controller = (
  <LinkToolbarController floatingUIOptions={floatingUIOptions} />
);

describe("LinkToolbarController", () => {
  describe("unit", () => {
    it("passes the selected link and dismissal callback to a custom toolbar", async ({
      setupEditor,
      selectText,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent,
        props: viewProps,
        children: (
          <LinkToolbarController
            floatingUIOptions={floatingUIOptions}
            linkToolbar={({ url, text, range, setToolbarOpen }) => (
              <div role="toolbar" aria-label="Custom links">
                <span>
                  {text}: {url}
                </span>
                <output aria-label="Link range">
                  {range.from}:{range.to}
                </output>
                <button onClick={() => setToolbarOpen?.(false)}>
                  Dismiss links
                </button>
              </div>
            )}
          />
        ),
      });
      await expect.element(page.getByRole("toolbar")).not.toBeInTheDocument();
      editor.focus();
      selectText(editor, "Linked").collapseToEnd();
      const toolbar = page.getByRole("toolbar", {
        name: "Custom links",
        exact: true,
      });
      await expect.element(toolbar).toBeVisible();
      await expect
        .element(
          toolbar.getByText("Linked text: https://example.com", {
            exact: true,
          }),
        )
        .toBeVisible();
      const link = editor
        .getExtension(LinkToolbarExtension)
        ?.getLinkAtSelection();
      assert(link);
      await expect
        .element(
          toolbar.getByRole("status", { name: "Link range", exact: true }),
        )
        .toHaveTextContent(`${link.range.from}:${link.range.to}`);
      await toolbar
        .getByRole("button", { name: "Dismiss links", exact: true })
        .click();
      await expect.element(toolbar).not.toBeInTheDocument();
    });

    it("renders the toolbar and its nested edit dialog in the supplied portal", async ({
      setupEditor,
      selectText,
      page,
      onTestFinished,
    }) => {
      const portal = document.createElement("div");
      document.body.append(portal);
      onTestFinished(() => portal.remove());
      const { editor } = await setupEditor({
        initialContent,
        props: viewProps,
        children: (
          <LinkToolbarController
            floatingUIOptions={floatingUIOptions}
            portalElement={portal}
          />
        ),
      });
      editor.focus();
      selectText(editor, "Linked").collapseToEnd();
      const toolbar = page.getByRole("toolbar");
      await expect.element(toolbar).toBeVisible();
      expect(portal.contains(toolbar.element())).toBe(true);
      await toolbar
        .getByRole("button", { name: "Edit link", exact: true })
        .click();
      const dialog = page.getByRole("dialog");
      await expect.element(dialog).toBeVisible();
      expect(portal.contains(dialog.element())).toBe(true);
    });
  });

  describe("integration", () => {
    it("opens at a linked caret without stealing focus and closes for plain text or a non-collapsed selection", async ({
      setupEditor,
      selectText,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent,
        props: viewProps,
        children: controller,
      });
      editor.focus();
      const before = editor.document;
      selectText(editor, "Linked").collapseToEnd();
      await expect.element(page.getByRole("toolbar")).toBeVisible();
      await expect.element(page.getByRole("textbox")).toHaveFocus();
      selectText(editor, "Linked text");
      await expect.element(page.getByRole("toolbar")).not.toBeInTheDocument();
      selectText(editor, "Other").collapseToEnd();
      await expect.element(page.getByRole("toolbar")).toBeVisible();
      editor.setTextCursorPosition("plain", "end");
      await expect.element(page.getByRole("toolbar")).not.toBeInTheDocument();
      expect(editor.document).toEqual(before);
    });

    it.for([true, false])(
      "opens from hover only when editable (editable: %s)",
      async (editable, { setupEditor, page, positionalMouse }) => {
        const { editor } = await setupEditor({
          initialContent,
          props: { ...viewProps, editable },
          children: controller,
        });
        editor.setTextCursorPosition("plain", "end");
        const link = page.getByRole("link", {
          name: "Linked text",
          exact: true,
        });
        await link.hover();
        const box = link.element().getBoundingClientRect();
        // Moving within the anchor reaches the hover listeners attached on entry.
        await positionalMouse({
          type: "move",
          x: box.left + box.width / 4,
          y: box.top + box.height / 2,
        });
        expect(link.element().matches(":hover")).toBe(true);
        const toolbar = page.getByRole("toolbar");
        if (editable) {
          await expect.element(toolbar).toBeVisible();
          await toolbar
            .getByRole("button", { name: "Edit link", exact: true })
            .click();
          await expect
            .element(page.getByPlaceholder("Edit URL"))
            .toHaveValue("https://example.com");
        } else {
          await expect.element(toolbar).not.toBeInTheDocument();
        }
      },
    );

    it("prioritizes the caret's link over a hovered link", async ({
      setupEditor,
      selectText,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent,
        props: viewProps,
        children: controller,
      });
      editor.focus();
      selectText(editor, "Linked").collapseToEnd();
      const toolbar = page.getByRole("toolbar");
      await expect.element(toolbar).toBeVisible();
      await page.getByRole("link", { name: "Other link", exact: true }).hover();
      await toolbar
        .getByRole("button", { name: "Edit link", exact: true })
        .click();
      await expect
        .element(page.getByPlaceholder("Edit URL"))
        .toHaveValue("https://example.com");
      await expect
        .element(page.getByPlaceholder("Edit title"))
        .toHaveValue("Linked text");
    });

    it("submits the edited link, closes the toolbar, and returns focus to the editor", async ({
      setupEditor,
      selectText,
      page,
      pressKey,
    }) => {
      const { editor } = await setupEditor({
        initialContent,
        props: viewProps,
        children: controller,
      });
      editor.focus();
      selectText(editor, "Linked").collapseToEnd();
      await page
        .getByRole("button", { name: "Edit link", exact: true })
        .click();
      await expect.element(page.getByPlaceholder("Edit URL")).toHaveFocus();
      await page.getByPlaceholder("Edit URL").fill("https://changed.example");
      await pressKey("Enter");
      await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
      await expect.element(page.getByRole("toolbar")).not.toBeInTheDocument();
      await expect
        .element(page.getByRole("link", { name: "Linked text", exact: true }))
        .toHaveAttribute("href", "https://changed.example");
      await expect.element(page.getByRole("textbox")).toHaveFocus();
    });

    it("closes a hover-opened toolbar when the pointer leaves the link and toolbar", async ({
      setupEditor,
      page,
      positionalMouse,
    }) => {
      const { editor } = await setupEditor({
        initialContent,
        props: viewProps,
        children: controller,
      });
      editor.setTextCursorPosition("plain", "end");
      const link = page.getByRole("link", { name: "Linked text", exact: true });
      await link.hover();
      const box = link.element().getBoundingClientRect();
      await positionalMouse({
        type: "move",
        x: box.left + box.width / 4,
        y: box.top + box.height / 2,
      });
      await expect.element(page.getByRole("toolbar")).toBeVisible();
      await page.getByText("Plain text", { exact: true }).hover();
      await expect.element(page.getByRole("toolbar")).not.toBeInTheDocument();
    });

    // TODO: Clearing the selected link unmounts the form despite frozen positioning.
    it.skip("keeps the edit form open while selection changes and closes after submitting the original link", async ({
      setupEditor,
      selectText,
      page,
      pressKey,
    }) => {
      const { editor } = await setupEditor({
        initialContent,
        props: viewProps,
        children: controller,
      });
      const before = editor.document;
      selectText(editor, "Linked").collapseToEnd();
      await page
        .getByRole("button", { name: "Edit link", exact: true })
        .click();
      const url = page.getByPlaceholder("Edit URL");
      await expect.element(url).toHaveFocus();
      editor.setTextCursorPosition("plain", "end");
      await expect.element(page.getByRole("dialog")).toBeVisible();
      await url.fill("https://changed.example");
      await pressKey("Enter");
      await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
      await expect.element(page.getByRole("toolbar")).not.toBeInTheDocument();
      await expect
        .element(page.getByRole("link", { name: "Linked text", exact: true }))
        .toHaveAttribute("href", "https://changed.example");
      await expect.element(page.getByRole("textbox")).toHaveFocus();
      expect(editor.document[1]).toEqual(before[1]);
    });

    it("dismisses on outside click and lets the outside control receive focus", async ({
      setupEditor,
      selectText,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent,
        props: viewProps,
        children: controller,
        outside: ({ children }) => (
          <>
            <button>Outside action</button>
            {children}
          </>
        ),
      });
      const before = editor.document;
      editor.focus();
      selectText(editor, "Linked").collapseToEnd();
      await expect.element(page.getByRole("toolbar")).toBeVisible();
      const outside = page.getByRole("button", {
        name: "Outside action",
        exact: true,
      });
      await outside.click();
      await expect.element(page.getByRole("toolbar")).not.toBeInTheDocument();
      await expect.element(outside).toHaveFocus();
      expect(editor.document).toEqual(before);
    });

    it("handles document changes while the editor view is remounting", async ({
      setupEditor,
      selectText,
      page,
    }) => {
      const { editor, rerender } = await setupEditor({
        initialContent,
        props: viewProps,
        children: controller,
      });
      editor.focus();
      selectText(editor, "Linked").collapseToEnd();
      const toolbar = page.getByRole("toolbar");
      await expect.element(toolbar).toBeVisible();

      // Change another block while the caret stays inside the link.
      const unsubscribe = editor.onUnmount(() => {
        editor.updateBlock("plain", { content: "Updated text" });
      });
      rerender({ editable: false });
      unsubscribe();
      await expect.element(page.getByText("Updated text")).toBeVisible();
      await expect.element(toolbar).not.toBeInTheDocument();

      rerender({ editable: true });
      editor.focus();
      selectText(editor, "Other").collapseToEnd();
      await expect.element(toolbar).toBeVisible();
    });

    it("stays closed for a read-only selection and closes when editing is disabled", async ({
      setupEditor,
      selectText,
      page,
    }) => {
      const { editor, rerender } = await setupEditor({
        initialContent,
        props: { ...viewProps, editable: false },
        children: controller,
      });
      selectText(editor, "Linked").collapseToEnd();
      await expect.element(page.getByRole("toolbar")).not.toBeInTheDocument();
      rerender({ editable: true });
      editor.focus();
      selectText(editor, "Other").collapseToEnd();
      await expect.element(page.getByRole("toolbar")).toBeVisible();
      rerender({ editable: false });
      await expect.element(page.getByRole("toolbar")).not.toBeInTheDocument();
      rerender({ editable: true });
      await expect.element(page.getByRole("toolbar")).not.toBeInTheDocument();
      editor.focus();
      selectText(editor, "Linked").collapseToEnd();
      await expect.element(page.getByRole("toolbar")).toBeVisible();
    });

    it("stays closed on unfocused selection or document changes and closes on blur", async ({
      setupEditor,
      selectText,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent,
        props: viewProps,
        children: controller,
        outside: ({ children }) => (
          <>
            <button>Outside action</button>
            {children}
          </>
        ),
      });
      const toolbar = page.getByRole("toolbar");
      const outside = page.getByRole("button", {
        name: "Outside action",
        exact: true,
      });

      selectText(editor, "Linked").collapseToEnd();
      await expect.element(toolbar).not.toBeInTheDocument();

      editor.updateBlock("plain", { content: "Remote update" });
      await expect.element(page.getByText("Remote update")).toBeVisible();
      await expect.element(toolbar).not.toBeInTheDocument();

      editor.focus();
      await expect.element(toolbar).toBeVisible();

      outside.element().focus();
      await expect.element(outside).toHaveFocus();
      await expect.element(toolbar).not.toBeInTheDocument();

      editor.updateBlock("plain", { content: "Another remote update" });
      await expect
        .element(page.getByText("Another remote update"))
        .toBeVisible();
      await expect.element(toolbar).not.toBeInTheDocument();
    });

    it("keeps focus inside its own UI open and still opens on hover while unfocused", async ({
      setupEditor,
      selectText,
      page,
      positionalMouse,
    }) => {
      const { editor } = await setupEditor({
        initialContent,
        props: viewProps,
        children: controller,
        outside: ({ children }) => (
          <>
            <button>Outside action</button>
            {children}
          </>
        ),
      });
      const toolbar = page.getByRole("toolbar");
      const outside = page.getByRole("button", {
        name: "Outside action",
        exact: true,
      });

      editor.focus();
      selectText(editor, "Linked").collapseToEnd();
      await expect.element(toolbar).toBeVisible();

      await toolbar
        .getByRole("button", { name: "Edit link", exact: true })
        .click();
      await expect.element(page.getByPlaceholder("Edit URL")).toHaveFocus();
      await expect.element(toolbar).toBeVisible();

      outside.element().focus();
      await expect.element(outside).toHaveFocus();
      await expect.element(toolbar).not.toBeInTheDocument();

      const otherLink = page.getByRole("link", {
        name: "Other link",
        exact: true,
      });
      await otherLink.hover();
      const box = otherLink.element().getBoundingClientRect();
      await positionalMouse({
        type: "move",
        x: box.left + box.width / 4,
        y: box.top + box.height / 2,
      });
      await expect.element(toolbar).toBeVisible();
      await toolbar
        .getByRole("button", { name: "Edit link", exact: true })
        .click();
      await expect
        .element(page.getByPlaceholder("Edit URL"))
        .toHaveValue("https://other.example");
    });

    it("closes a hover toolbar when an unfocused document update shifts its link", async ({
      setupEditor,
      page,
      positionalMouse,
    }) => {
      const { editor } = await setupEditor({
        initialContent,
        props: viewProps,
        children: controller,
      });
      const toolbar = page.getByRole("toolbar");
      const otherLink = page.getByRole("link", {
        name: "Other link",
        exact: true,
      });

      await otherLink.hover();
      const box = otherLink.element().getBoundingClientRect();
      await positionalMouse({
        type: "move",
        x: box.left + box.width / 4,
        y: box.top + box.height / 2,
      });
      await expect.element(toolbar).toBeVisible();

      editor.updateBlock("plain", {
        content: "Inserted text shifting positions before the hovered link",
      });
      await expect.element(toolbar).not.toBeInTheDocument();
    });
  });

  describe("keyboard", () => {
    it("dismisses with Escape and returns focus to the editor", async ({
      setupEditor,
      selectText,
      page,
      pressKey,
    }) => {
      const { editor } = await setupEditor({
        initialContent,
        props: viewProps,
        children: controller,
      });
      editor.focus();
      selectText(editor, "Linked").collapseToEnd();
      const before = editor.document;
      await expect.element(page.getByRole("toolbar")).toBeVisible();
      await pressKey("Tab");
      await expect
        .element(page.getByRole("button", { name: "Edit link", exact: true }))
        .toHaveFocus();
      await pressKey("Escape");
      await expect.element(page.getByRole("toolbar")).not.toBeInTheDocument();
      await expect.element(page.getByRole("textbox")).toHaveFocus();
      expect(editor.document).toEqual(before);
    });
  });
});
