import type { PartialBlock } from "@blocknote/core";
import { LinkToolbarExtension } from "@blocknote/core/extensions";
import { assert, describe, expect, vi } from "vite-plus/test";

import type { BrowserContext } from "../../../../../../tests/src/fixtures/editor.js";
import { EditLinkButton } from "./EditLinkButton.js";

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
] satisfies PartialBlock[];

async function setup(
  {
    setupEditor,
    selectText,
  }: Pick<BrowserContext, "setupEditor" | "selectText">,
  editable = true,
) {
  const result = await setupEditor({
    initialContent,
    props: { ...viewProps, editable },
  });
  selectText(result.editor, "Linked").collapseToEnd();
  const link = result.editor
    .getExtension(LinkToolbarExtension)
    ?.getLinkAtSelection();
  assert(link);
  const close = vi.fn();
  const freeze = vi.fn();
  const props = {
    url: link.mark.attrs.href,
    text: link.text,
    range: link.range,
    setToolbarOpen: close,
    setToolbarPositionFrozen: freeze,
  };
  result.rerender({ children: <EditLinkButton {...props} /> });
  return { ...result, close, freeze, props };
}

describe("EditLinkButton", () => {
  describe("unit", () => {
    it("prefills the link fields and freezes positioning only while the form is open", async ({
      setupEditor,
      selectText,
      page,
      pressKey,
    }) => {
      const { editor, freeze } = await setup({ setupEditor, selectText });
      const before = editor.document;
      await page
        .getByRole("button", { name: "Edit link", exact: true })
        .click();
      await expect
        .element(page.getByPlaceholder("Edit URL"))
        .toHaveValue("https://example.com");
      await expect
        .element(page.getByPlaceholder("Edit title"))
        .toHaveValue("Linked text");
      expect(freeze).toHaveBeenLastCalledWith(true);
      await pressKey("Escape");
      await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
      expect(freeze).toHaveBeenLastCalledWith(false);
      expect(editor.document).toEqual(before);
    });

    it("refreshes the form when a different link is supplied", async ({
      setupEditor,
      selectText,
      page,
    }) => {
      const { editor, rerender, props } = await setup({
        setupEditor,
        selectText,
      });
      const before = editor.document;
      await page
        .getByRole("button", { name: "Edit link", exact: true })
        .click();
      await page.getByPlaceholder("Edit URL").fill("unsaved.example");
      rerender({
        children: (
          <EditLinkButton
            {...props}
            url="https://other.example"
            text="Other link"
          />
        ),
      });
      await expect
        .element(page.getByPlaceholder("Edit URL"))
        .toHaveValue("https://other.example");
      await expect
        .element(page.getByPlaceholder("Edit title"))
        .toHaveValue("Other link");
      expect(editor.document).toEqual(before);
    });
  });

  describe("integration", () => {
    it.for([
      ["changed.example/path", "https://changed.example/path"],
      ["https://changed.example/path", "https://changed.example/path"],
      ["mailto:hello@example.com", "mailto:hello@example.com"],
    ])(
      "submits %s for the supplied link, preserves surrounding content, and closes the toolbar",
      async (
        [url, expected],
        { setupEditor, selectText, page, pressKey, compareDocuments },
      ) => {
        const { editor, close, freeze } = await setup({
          setupEditor,
          selectText,
        });
        const before = editor.document;
        selectText(editor, "Other").collapseToEnd();
        await page
          .getByRole("button", { name: "Edit link", exact: true })
          .click();
        await page.getByPlaceholder("Edit URL").fill(url);
        await page.getByPlaceholder("Edit title").fill("Updated text");
        await pressKey("Enter");
        expect(compareDocuments(before, editor.document)).toEqual(`BEFORE:
<block-text path="0" type="paragraph">Before <link href="https://example.com">Linked text</link> after <link href="https://other.example">Other link</link></block-text>

AFTER:
<block-text path="0" type="paragraph">Before <link href="${expected}">Updated text</link> after <link href="https://other.example">Other link</link></block-text>`);
        expect(close).toHaveBeenCalledExactlyOnceWith(false);
        expect(freeze).toHaveBeenLastCalledWith(false);
      },
    );

    // TODO: EditLinkMenuItems submits edits without checking editor.isEditable.
    it.skip.for([false, true])(
      "does not edit while read-only (initially editable: %s)",
      async (editable, { setupEditor, selectText, page, pressKey }) => {
        const { editor, rerender } = await setup(
          { setupEditor, selectText },
          editable,
        );
        const before = editor.document;
        if (editable) {
          await expect
            .element(
              page.getByRole("button", { name: "Edit link", exact: true }),
            )
            .toBeVisible();
          rerender({ editable: false });
          await expect.poll(() => editor.isEditable).toBe(false);
        }
        await page
          .getByRole("button", { name: "Edit link", exact: true })
          .click();
        await page.getByPlaceholder("Edit URL").fill("https://changed.example");
        await pressKey("Enter");
        expect(editor.document).toEqual(before);
      },
    );
  });

  describe("aria", () => {
    it("connects the named trigger to its dialog and exposes both fields", async ({
      setupEditor,
      selectText,
      page,
    }) => {
      await setup({ setupEditor, selectText });
      const button = page.getByRole("button", {
        name: "Edit link",
        exact: true,
      });
      await expect.element(button).toHaveAttribute("aria-haspopup", "dialog");
      await expect.element(button).toHaveAttribute("aria-expanded", "false");
      await button.click();
      const dialog = page.getByRole("dialog", {
        name: "Edit link",
        exact: true,
      });
      await expect.element(dialog).toBeVisible();
      await expect.element(button).toHaveAttribute("aria-expanded", "true");
      await expect
        .element(button)
        .toHaveAttribute("aria-controls", dialog.element().id);
      await expect
        .element(dialog)
        .toHaveAttribute("aria-labelledby", button.element().id);
      await expect
        .element(dialog.getByRole("textbox", { name: "Edit URL", exact: true }))
        .toHaveAttribute("dir", "ltr");
      await expect
        .element(
          dialog.getByRole("textbox", { name: "Edit title", exact: true }),
        )
        .toHaveAttribute("dir", "auto");
    });
  });

  describe("axe", () => {
    it("checks the closed trigger", async ({
      setupEditor,
      selectText,
      page,
      runAxe,
    }) => {
      await setup({ setupEditor, selectText });
      const button = page.getByRole("button", {
        name: "Edit link",
        exact: true,
      });
      await expect.element(button).toBeVisible();
      expect((await runAxe(button)).violations).toEqual([]);
    });
    it("checks the open edit dialog", async ({
      setupEditor,
      selectText,
      page,
      runAxe,
    }) => {
      await setup({ setupEditor, selectText });
      await page
        .getByRole("button", { name: "Edit link", exact: true })
        .click();
      const dialog = page.getByRole("dialog");
      await expect.element(dialog).toBeVisible();
      expect((await runAxe(dialog)).violations).toEqual([]);
    });
  });

  describe("keyboard", () => {
    it.for(["Enter", "Space"])(
      "opens with %s and cancels with Escape, returning focus to the trigger",
      async (
        key,
        { setupEditor, selectText, page, pressKey, captureFocusOutline },
      ) => {
        const { editor } = await setup({ setupEditor, selectText });
        const before = editor.document;
        editor.focus();
        const button = page.getByRole("button", {
          name: "Edit link",
          exact: true,
        });
        await expect.element(button).toBeVisible();
        const compare = captureFocusOutline(button);
        await pressKey("Tab");
        await expect.element(button).toHaveFocus();
        await compare();
        await pressKey(key);
        await expect.element(page.getByPlaceholder("Edit URL")).toHaveFocus();
        await page.getByPlaceholder("Edit URL").fill("unsaved.example");
        await pressKey("Escape");
        await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
        await expect.element(button).toHaveFocus();
        expect(editor.document).toEqual(before);
      },
    );

    it("tabs between URL and title fields and submits from the URL field", async ({
      setupEditor,
      selectText,
      page,
      pressKey,
    }) => {
      const { editor, close } = await setup({ setupEditor, selectText });
      await page
        .getByRole("button", { name: "Edit link", exact: true })
        .click();
      const url = page.getByPlaceholder("Edit URL");
      const title = page.getByPlaceholder("Edit title");
      await expect.element(url).toHaveFocus();
      await pressKey("Tab");
      await expect.element(title).toHaveFocus();
      await pressKey("Shift+Tab");
      await expect.element(url).toHaveFocus();
      await url.fill("https://changed.example");
      await pressKey("Enter");
      await expect
        .element(page.getByRole("link", { name: "Linked text", exact: true }))
        .toHaveAttribute("href", "https://changed.example");
      expect(close).toHaveBeenCalledExactlyOnceWith(false);
      await expect
        .element(page.elementLocator(editor.domElement!))
        .toHaveFocus();
    });

    // TODO: Mantine form-popover inputs have no replacement for their removed focus border.
    it.skip.for(["Edit URL", "Edit title"])(
      "shows a keyboard focus indicator on %s",
      async (
        name,
        { setupEditor, selectText, page, pressKey, captureFocusOutline },
      ) => {
        await setup({ setupEditor, selectText });
        await page
          .getByRole("button", { name: "Edit link", exact: true })
          .click();
        const url = page.getByPlaceholder("Edit URL");
        const title = page.getByPlaceholder("Edit title");
        await expect.element(url).toHaveFocus();
        if (name === "Edit URL") {
          await pressKey("Tab");
          await expect.element(title).toHaveFocus();
        }
        const input = page.getByPlaceholder(name);
        const compare = captureFocusOutline(input);
        await pressKey(name === "Edit URL" ? "Shift+Tab" : "Tab");
        await expect.element(input).toHaveFocus();
        await compare();
      },
    );
  });
});
