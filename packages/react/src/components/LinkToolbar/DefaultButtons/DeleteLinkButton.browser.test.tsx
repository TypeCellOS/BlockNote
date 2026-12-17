import type { PartialBlock } from "@blocknote/core";
import { LinkToolbarExtension } from "@blocknote/core/extensions";
import { assert, describe, expect, vi } from "vite-plus/test";

import type { BrowserContext } from "../../../../../../tests/src/fixtures/editor.js";
import { DeleteLinkButton } from "./DeleteLinkButton.js";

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
      {
        type: "link",
        href: "https://example.com",
        content: [
          { type: "text", text: "Linked text", styles: { bold: true } },
        ],
      },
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
  result.rerender({
    children: <DeleteLinkButton range={link.range} setToolbarOpen={close} />,
  });
  return { ...result, close };
}

describe("DeleteLinkButton", () => {
  describe("integration", () => {
    it("removes only the target link, preserves text and styles, and closes the toolbar", async ({
      setupEditor,
      selectText,
      page,
      compareDocuments,
    }) => {
      const { editor, close } = await setup({ setupEditor, selectText });
      const before = editor.document;
      // The supplied range, rather than the current selection, identifies the link.
      selectText(editor, "Other").collapseToEnd();
      await page
        .getByRole("button", { name: "Remove link", exact: true })
        .click();
      expect(compareDocuments(before, editor.document)).toEqual(`BEFORE:
<block-text path="0" type="paragraph">Before <link href="https://example.com"><text bold=true>Linked text</text></link> after <link href="https://other.example">Other link</link></block-text>

AFTER:
<block-text path="0" type="paragraph">Before <text bold=true>Linked text</text> after <link href="https://other.example">Other link</link></block-text>`);
      expect(close).toHaveBeenCalledExactlyOnceWith(false);
    });

    // TODO: DeleteLinkButton invokes deleteLink without checking editor.isEditable.
    it.skip.for([false, true])(
      "does not unlink while read-only and works after re-enabling editing (initially editable: %s)",
      async (editable, { setupEditor, selectText, page }) => {
        const { editor, rerender } = await setup(
          { setupEditor, selectText },
          editable,
        );
        const before = editor.document;
        const button = page.getByRole("button", {
          name: "Remove link",
          exact: true,
        });
        if (editable) {
          await expect.element(button).toBeVisible();
          rerender({ editable: false });
          await expect.poll(() => editor.isEditable).toBe(false);
        }
        await button.click();
        expect(editor.document).toEqual(before);
        rerender({ editable: true });
        await expect.poll(() => editor.isEditable).toBe(true);
        await button.click();
        await expect
          .element(page.getByRole("link", { name: "Linked text", exact: true }))
          .not.toBeInTheDocument();
      },
    );
  });

  describe("aria", () => {
    it("names the icon-only action", async ({
      setupEditor,
      selectText,
      page,
    }) => {
      await setup({ setupEditor, selectText });
      await expect.element(
        page.getByRole("button", { name: "Remove link", exact: true }),
      ).toMatchAriaInlineSnapshot(`
        - button "Remove link":
          - img
      `);
    });
  });

  describe("axe", () => {
    it("has no automated accessibility violations", async ({
      setupEditor,
      selectText,
      page,
      runAxe,
    }) => {
      await setup({ setupEditor, selectText });
      const button = page.getByRole("button", {
        name: "Remove link",
        exact: true,
      });
      await expect.element(button).toBeVisible();
      expect((await runAxe(button)).violations).toEqual([]);
    });
  });

  describe("keyboard", () => {
    it.for(["Enter", "Space"])(
      "activates with %s and shows a focus ring",
      async (
        key,
        { setupEditor, selectText, page, pressKey, captureFocusOutline },
      ) => {
        const { editor, close } = await setup({ setupEditor, selectText });
        editor.focus();
        const button = page.getByRole("button", {
          name: "Remove link",
          exact: true,
        });
        await expect.element(button).toBeVisible();
        const compare = captureFocusOutline(button);
        await pressKey("Tab");
        await expect.element(button).toHaveFocus();
        await compare();
        await pressKey(key);
        await expect
          .element(page.getByRole("link", { name: "Linked text", exact: true }))
          .not.toBeInTheDocument();
        expect(close).toHaveBeenCalledExactlyOnceWith(false);
      },
    );
  });
});
