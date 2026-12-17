import { describe, expect, vi } from "vite-plus/test";

import { OpenLinkButton } from "./OpenLinkButton.js";

const viewProps = {
  formattingToolbar: false,
  linkToolbar: false,
  sideMenu: false,
  slashMenu: false,
};

describe("OpenLinkButton", () => {
  describe("unit", () => {
    it.for([
      ["https://example.com/docs", "https://example.com/docs"],
      ["mailto:hello@example.com", "mailto:hello@example.com"],
      ["javascript:alert(1)", "#"],
      ["https://[", "#"],
    ])(
      "opens %s using the sanitized destination",
      async ([url, expected], { setupEditor, page, onTestFinished }) => {
        const open = vi.spyOn(window, "open").mockReturnValue(null);
        onTestFinished(() => open.mockRestore());
        const { editor } = await setupEditor({
          props: viewProps,
          children: <OpenLinkButton url={url} />,
        });
        const before = editor.document;
        await page
          .getByRole("button", {
            name: editor.dictionary.link_toolbar.open.tooltip,
            exact: true,
          })
          .click();
        expect(open).toHaveBeenCalledExactlyOnceWith(expected, "_blank");
        expect(editor.document).toEqual(before);
      },
    );

    it("remains available in read-only mode", async ({
      setupEditor,
      page,
      onTestFinished,
    }) => {
      const open = vi.spyOn(window, "open").mockReturnValue(null);
      onTestFinished(() => open.mockRestore());
      const { editor } = await setupEditor({
        props: { ...viewProps, editable: false },
        children: <OpenLinkButton url="https://example.com" />,
      });
      const before = editor.document;
      await page
        .getByRole("button", { name: "Open in new tab", exact: true })
        .click();
      expect(open).toHaveBeenCalledExactlyOnceWith(
        "https://example.com/",
        "_blank",
      );
      expect(editor.document).toEqual(before);
    });
  });

  describe("aria", () => {
    it("names the icon-only action", async ({ setupEditor, page }) => {
      await setupEditor({
        props: viewProps,
        children: <OpenLinkButton url="https://example.com" />,
      });
      await expect.element(
        page.getByRole("button", { name: "Open in new tab", exact: true }),
      ).toMatchAriaInlineSnapshot(`
        - button "Open in new tab":
          - img
      `);
    });
  });

  describe("axe", () => {
    it("has no automated accessibility violations", async ({
      setupEditor,
      page,
      runAxe,
    }) => {
      await setupEditor({
        props: viewProps,
        children: <OpenLinkButton url="https://example.com" />,
      });
      const button = page.getByRole("button", {
        name: "Open in new tab",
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
        { setupEditor, page, pressKey, captureFocusOutline, onTestFinished },
      ) => {
        const open = vi.spyOn(window, "open").mockReturnValue(null);
        onTestFinished(() => open.mockRestore());
        const { editor } = await setupEditor({
          props: viewProps,
          children: <OpenLinkButton url="https://example.com" />,
        });
        editor.focus();
        const button = page.getByRole("button", {
          name: "Open in new tab",
          exact: true,
        });
        const compare = captureFocusOutline(button);
        await pressKey("Tab");
        await expect.element(button).toHaveFocus();
        await compare();
        await pressKey(key);
        expect(open).toHaveBeenCalledExactlyOnceWith(
          "https://example.com/",
          "_blank",
        );
      },
    );
  });
});
