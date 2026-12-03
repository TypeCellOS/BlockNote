import { type PartialBlock, mapTableCell } from "@blocknote/core";
import { TableHandlesExtension } from "@blocknote/core/extensions";
import { assert, describe, expect, vi } from "vite-plus/test";
import type { BrowserContext } from "../../../../../tests/src/fixtures/editor.js";
import { TableCellButton } from "./TableCellButton.js";

const viewProps = {
  tableHandles: false,
  sideMenu: false,
  formattingToolbar: false,
  linkToolbar: false,
  slashMenu: false,
};
async function mount(
  setupEditor: BrowserContext["setupEditor"],
  page: BrowserContext["page"],
  options: {
    merged?: boolean;
    splitCells?: boolean;
    cellTextColor?: boolean;
    cellBackgroundColor?: boolean;
  } = {},
) {
  const initialContent: PartialBlock[] = [
    { id: "before", type: "paragraph", content: "Before" },
    {
      id: "table",
      type: "table",
      content: {
        type: "tableContent",
        rows: options.merged
          ? [
              {
                cells: [
                  { type: "tableCell", props: { colspan: 2 }, content: "A" },
                ],
              },
              { cells: ["C", "D"] },
            ]
          : [{ cells: ["A", "B"] }, { cells: ["C", "D"] }],
      },
    },
    { id: "after", type: "paragraph", content: "Keep" },
  ];
  const hideOtherElements = vi.fn();
  const result = await setupEditor({
    initialContent,
    tables: {
      splitCells: options.splitCells ?? true,
      cellTextColor: options.cellTextColor ?? true,
      cellBackgroundColor: options.cellBackgroundColor ?? true,
    },
    props: viewProps,
    children: <TableCellButton hideOtherElements={hideOtherElements} />,
  });
  await page.getByRole("cell", { name: "A", exact: true }).hover();
  return { ...result, button: page.getByRole("button"), hideOtherElements };
}

describe("TableCellButton", () => {
  describe("unit", () => {
    it("hides when all cell features are disabled", async ({
      setupEditor,
      page,
    }) => {
      const { button } = await mount(setupEditor, page, {
        splitCells: false,
        cellTextColor: false,
        cellBackgroundColor: false,
      });
      await expect.element(button).not.toBeInTheDocument();
    });
    it.for([
      { merged: false, splitCells: true, visible: false },
      { merged: true, splitCells: false, visible: false },
      { merged: true, splitCells: true, visible: true },
    ])(
      "offers Split only for a merged cell with splitting enabled: %j",
      async ({ visible, ...options }, { setupEditor, page }) => {
        const { button } = await mount(setupEditor, page, options);
        await button.click();
        const split = page.getByRole("menuitem", {
          name: "Split cell",
          exact: true,
        });
        if (visible) {
          await expect.element(split).toBeVisible();
        } else {
          await expect.element(split).not.toBeInTheDocument();
        }
      },
    );
    // TODO: TableCellButton does not gate standalone rendering on editability.
    it.skip("hides in read-only mode", async ({ setupEditor, page }) => {
      const { button, rerender } = await mount(setupEditor, page);
      rerender({ editable: false });
      await expect.element(button).not.toBeInTheDocument();
      rerender({ editable: true });
      await expect.element(button).toBeVisible();
    });
  });
  describe("integration", () => {
    it("freezes the targeted cell until dismissal", async ({
      setupEditor,
      page,
      pressKey,
    }) => {
      const { editor, button, hideOtherElements } = await mount(
        setupEditor,
        page,
      );
      const extension = editor.getExtension(TableHandlesExtension);
      assert(extension);
      await button.click();
      expect(hideOtherElements).toHaveBeenLastCalledWith(true);
      await page.getByRole("cell", { name: "D", exact: true }).hover();
      expect(extension.store.state).toMatchObject({ rowIndex: 0, colIndex: 0 });
      await pressKey("Escape");
      expect(hideOtherElements).toHaveBeenLastCalledWith(false);
      await page.getByRole("cell", { name: "C", exact: true }).hover();
      await expect
        .poll(() => extension.store.state)
        .toMatchObject({ rowIndex: 1, colIndex: 0 });
    });
    it("splits a merged cell without changing its text or other rows", async ({
      setupEditor,
      page,
    }) => {
      const { editor, button } = await mount(setupEditor, page, {
        merged: true,
      });
      const original = editor.getBlock("table");
      assert(original?.type === "table");
      const other = editor.getBlock("after");
      await button.click();
      await page
        .getByRole("menuitem", { name: "Split cell", exact: true })
        .click();
      const table = editor.getBlock("table");
      assert(table?.type === "table");
      expect(table.content.rows[0].cells).toEqual([
        {
          ...mapTableCell(original.content.rows[0].cells[0]),
          props: {
            ...mapTableCell(original.content.rows[0].cells[0]).props,
            colspan: 1,
          },
        },
        mapTableCell([]),
      ]);
      expect(table.content.rows[1]).toEqual(original.content.rows[1]);
      expect(editor.getBlock("after")).toEqual(other);
    });
    it.for(["textColor", "backgroundColor"] as const)(
      "changes only the targeted cell's %s",
      async (color, { setupEditor, page }) => {
        const { editor, button } = await mount(setupEditor, page);
        const original = editor.getBlock("table");
        assert(original?.type === "table");
        await button.click();
        await page
          .getByRole("menuitem", { name: "Colors", exact: true })
          .hover();
        await page
          .getByRole("menuitem", { name: "Gray" })
          .nth(color === "textColor" ? 0 : 1)
          .click();
        const first = mapTableCell(original.content.rows[0].cells[0]);
        expect(editor.getBlock("table")).toEqual({
          ...original,
          content: {
            ...original.content,
            rows: [
              {
                ...original.content.rows[0],
                cells: [
                  { ...first, props: { ...first.props, [color]: "gray" } },
                  original.content.rows[0].cells[1],
                ],
              },
              original.content.rows[1],
            ],
          },
        });
      },
    );
  });
  describe("aria", () => {
    // TODO: TableCellButton does not pass an accessible label to its trigger.
    it.skip("names the cell menu trigger", async ({ setupEditor, page }) => {
      const { button } = await mount(setupEditor, page);
      await expect.element(button).toHaveAccessibleName(/\S/);
    });
    it("exposes its menu relationship", async ({ setupEditor, page }) => {
      const { button } = await mount(setupEditor, page);
      await expect.element(button).toHaveAttribute("aria-haspopup", "menu");
      await expect.element(button).toHaveAttribute("aria-expanded", "false");
      await button.click();
      const menu = page.getByRole("menu");
      await expect.element(menu).toBeVisible();
      await expect.element(button).toHaveAttribute("aria-expanded", "true");
      expect(button.element().getAttribute("aria-controls")).toBe(
        menu.element().id,
      );
    });
  });
  describe("axe", () => {
    // TODO: The default trigger fails button-name and target-size.
    it.skip("checks the closed trigger", async ({
      setupEditor,
      page,
      runAxe,
    }) => {
      const { button } = await mount(setupEditor, page);
      expect((await runAxe(button)).violations).toEqual([]);
    });
    // TODO: Mantine inserts div[tabindex] under role=menu (aria-required-children).
    it.skip("checks the open cell menu", async ({
      setupEditor,
      page,
      runAxe,
    }) => {
      const { button } = await mount(setupEditor, page, { merged: true });
      await button.click();
      const menu = page.getByRole("menu");
      await expect.element(menu).toBeVisible();
      expect((await runAxe(menu)).violations).toEqual([]);
    });
    it("checks the color submenu", async ({ setupEditor, page, runAxe }) => {
      const { button } = await mount(setupEditor, page);
      await button.click();
      const colors = page.getByRole("menuitem", {
        name: "Colors",
        exact: true,
      });
      expect((await runAxe(colors)).violations).toEqual([]);
      await colors.hover();
      const submenu = page.getByRole("menu").last();
      await expect
        .element(submenu.getByRole("menuitem", { name: "Gray" }).first())
        .toBeVisible();
      expect((await runAxe(submenu)).violations).toEqual([]);
    });
  });
  describe("keyboard", () => {
    it("is reachable with Tab and has a visible focus indicator", async ({
      setupEditor,
      page,
      pressKey,
      captureFocusOutline,
    }) => {
      const { editor, button } = await mount(setupEditor, page);
      // Tab within a table navigates cells; start outside the table.
      editor.setTextCursorPosition("before", "end");
      editor.focus();
      const compare = captureFocusOutline(button);
      await pressKey("Tab");
      await expect.element(button).toHaveFocus();
      await compare();
    });
    it.for(["Enter", "Space"])(
      "opens with %s and dismisses with Escape",
      async (key, { setupEditor, page, pressKey }) => {
        const { button } = await mount(setupEditor, page, { merged: true });
        button.element().focus();
        await pressKey(key);
        await expect.element(page.getByRole("menu")).toBeVisible();
        await pressKey("ArrowDown");
        await expect
          .element(
            page.getByRole("menuitem", { name: "Split cell", exact: true }),
          )
          .toHaveFocus();
        await pressKey("Escape");
        await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
        await expect.element(button).toHaveFocus();
      },
    );
    it("activates Split with the keyboard", async ({
      setupEditor,
      page,
      pressKey,
    }) => {
      const { button } = await mount(setupEditor, page, { merged: true });
      button.element().focus();
      await pressKey("Enter");
      await expect.element(page.getByRole("menu")).toBeVisible();
      await pressKey("ArrowDown");
      await expect
        .element(
          page.getByRole("menuitem", { name: "Split cell", exact: true }),
        )
        .toHaveFocus();
      await pressKey("Enter");
      await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
    });
  });
});
