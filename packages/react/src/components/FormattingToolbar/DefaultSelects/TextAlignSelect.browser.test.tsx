import { describe, expect } from "vite-plus/test";
import { viewProps } from "../DefaultButtons/defaultButton.test.fixture.js";
import { TextAlignSelect } from "./TextAlignSelect.js";

describe("TextAlignSelect", () => {
  describe("unit", () => {
    it("tracks the cursor and hides for unsupported or read-only content", async ({
      setupEditor,
      page,
    }) => {
      const { editor, rerender } = await setupEditor({
        props: viewProps,
        children: <TextAlignSelect />,
        initialContent: [
          { id: "text", type: "paragraph", content: "Text" },
          { id: "divider", type: "divider" },
          { id: "title", type: "heading", props: { textAlignment: "center" } },
        ],
      });
      const button = page.getByRole("button");
      await expect.element(button).toHaveAccessibleName("Align text left");
      editor.setTextCursorPosition("divider");
      await expect.element(button).not.toBeInTheDocument();
      editor.setTextCursorPosition("title");
      await expect.element(button).toHaveAccessibleName("Align text center");
      rerender({ editable: false });
      await expect.element(button).not.toBeInTheDocument();
    });
  });

  describe("integration", () => {
    it.for(["mantine", "ariakit", "shadcn"] as const)(
      "shows only the current icon and justifies a mixed selection in %s",
      async (skin, { setupEditor, page }) => {
        const { editor } = await setupEditor({
          skin,
          props: viewProps,
          children: <TextAlignSelect />,
          initialContent: [
            { id: "a", type: "paragraph", content: "One" },
            {
              id: "b",
              type: "paragraph",
              content: "Two",
              props: { textAlignment: "right" },
            },
          ],
        });
        editor.setSelection("a", "b");
        const button = page.getByRole("button", { name: "Align text left" });
        await expect.element(button).toBeVisible();
        expect(button.element().textContent).toBe("");
        const icon = button.element().querySelector("svg")!.innerHTML;
        await button.click();
        const menu = page.getByRole("menu");
        for (const label of ["Left", "Center", "Right", "Justify"]) {
          await expect
            .element(menu.getByText(label, { exact: true }))
            .toBeVisible();
        }
        await menu.getByText("Justify").click();
        for (const id of ["a", "b"]) {
          expect(editor.getBlock(id)?.props).toMatchObject({
            textAlignment: "justify",
          });
        }
        const updated = page.getByRole("button", { name: "Justify text" });
        await expect.element(updated).toBeVisible();
        expect(updated.element().querySelector("svg")!.innerHTML).not.toBe(
          icon,
        );
        await expect.element(menu).not.toBeInTheDocument();
      },
    );
  });

  describe("axe", () => {
    it("checks the trigger and open menu", async ({
      setupEditor,
      page,
      runAxe,
    }) => {
      await setupEditor({ props: viewProps, children: <TextAlignSelect /> });
      const button = page.getByRole("button", { name: "Align text left" });
      expect((await runAxe(button)).violations).toEqual([]);
      await button.click();
      const menu = page.getByRole("menu");
      await expect.element(menu).toBeVisible();
      // Mantine adds a focusable presentation placeholder, as in ColorStyleButton.
      expect((await runAxe(menu)).violations).toMatchObject([
        {
          id: "aria-required-children",
          nodes: [
            {
              any: [
                {
                  data: {
                    messageKey: "unallowed",
                    values: "[role=presentation]",
                  },
                },
              ],
              all: [],
              none: [],
            },
          ],
        },
      ]);
    });
  });

  describe("keyboard", () => {
    it("chooses center and returns focus to the editor", async ({
      setupEditor,
      page,
      pressKey,
    }) => {
      const { editor } = await setupEditor({
        props: viewProps,
        children: <TextAlignSelect />,
      });
      editor.focus();
      await pressKey("Tab");
      await expect
        .element(page.getByRole("button", { name: "Align text left" }))
        .toHaveFocus();
      await pressKey("Enter");
      const menu = page.getByRole("menu");
      await expect
        .poll(() => menu.element().contains(document.activeElement))
        .toBe(true);
      await pressKey("ArrowDown");
      await expect
        .element(page.getByRole("menuitem", { name: "Left" }))
        .toHaveFocus();
      await pressKey("ArrowDown");
      await pressKey("Enter");
      await expect
        .element(page.getByRole("button", { name: "Align text center" }))
        .toBeVisible();
      await expect.element(page.getByRole("textbox")).toHaveFocus();
    });
  });
});
