import {
  schema,
  tableDocument,
  tableTypes,
  viewProps,
  emptyCell,
  menuViolations,
} from "./tableFixtures.js";

import {
  TableBehaviorExtension,
  TableHandlesExtension,
} from "@blocknote/core/extensions";
import { assert, describe, expect } from "vite-plus/test";
import type { BrowserContext } from "../../../../../tests/src/fixtures/editor.js";
import { TableCellButton } from "./TableCellButton.js";

describe("TableCellButton", () => {
  describe("integration", () => {
    it.for(["simple", "rich"] as const)(
      "colors and splits the hovered merged cell in the %s table",
      async (id, { setupEditor, page, positionalMouse }) => {
        const { editor, rootNode, rerender } = await setupEditor({
          schema,
          props: { sideMenu: false, formattingToolbar: false },
          tables: {
            splitCells: true,
            cellTextColor: id === "simple",
            cellBackgroundColor: id === "rich",
          },
          initialContent: [
            {
              id: "simple",
              type: "table",
              content: {
                type: "tableContent",
                rows: [
                  {
                    cells: [
                      { type: "tableCell", props: { rowspan: 2 } },
                      { type: "tableCell", content: "Above" },
                      { type: "tableCell", content: "Neighbor" },
                    ],
                  },
                  {
                    cells: [
                      {
                        type: "tableCell",
                        props: { colspan: 2 },
                        content: ["Merged"],
                      },
                    ],
                  },
                ],
              },
            },
            {
              id: "rich",
              type: "blockTable",
              content: {
                type: "blockTableContent",
                rows: [
                  {
                    cells: [
                      { type: "blockTableCell", props: { rowspan: 2 } },
                      { type: "blockTableCell" },
                      { type: "blockTableCell" },
                    ],
                  },
                  {
                    cells: [
                      {
                        type: "blockTableCell",
                        props: { colspan: 2 },
                        content: [
                          { id: "rich-paragraph", content: "Merged" },
                          {
                            id: "rich-list",
                            type: "bulletListItem",
                            content: "List",
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            },
            { id: "outside", content: "Outside" },
          ],
        });
        const otherId = id === "simple" ? "rich" : "simple";
        const otherTable = editor.getBlock(otherId);
        const originalList = editor.getBlock("rich-list");
        const target = `[data-id="${id}"] tbody tr:nth-child(2)`;
        const colorAttribute =
          id === "simple" ? "data-text-color" : "data-background-color";
        const colors = page.getByRole("menuitem", {
          name: editor.dictionary.drag_handle.colors_menuitem,
        });
        const split = page.getByRole("menuitem", {
          name: editor.dictionary.table_handle.split_cell_menuitem,
        });

        async function openCellMenu() {
          const cell = rootNode.querySelector(`${target} > :first-child`);
          assert(cell);
          const cellRect = cell.getBoundingClientRect();
          await positionalMouse({
            type: "move",
            x: cellRect.left + cellRect.width / 2,
            y: cellRect.top + cellRect.height / 2,
          });
          const handle = () => rootNode.querySelector(".bn-table-cell-handle");
          await expect.poll(handle).not.toBeNull();
          await expect.element(page.elementLocator(handle()!)).toBeEnabled();
          const handleRect = handle()!.getBoundingClientRect();
          await positionalMouse({
            type: "click",
            x: handleRect.left + handleRect.width / 2,
            y: handleRect.top + handleRect.height / 2,
          });
        }

        editor.setTextCursorPosition("outside");
        await openCellMenu();
        await colors.hover();
        const blue = page.getByRole("menuitem", {
          name: "A Blue",
          exact: true,
        });
        await expect.element(blue).toBeVisible();
        // The Mantine menu reserves checkmark space for unselected colors.
        const unchecked = () => blue.element().querySelector(".bn-tick-space");
        expect(unchecked()).not.toBeNull();
        const behavior = editor.getExtension(TableBehaviorExtension);
        assert(behavior);
        behavior.setHandleColor({
          axis: "cell",
          id,
          targetCell: { row: 1, col: 0 },
          attribute: id === "simple" ? "textColor" : "backgroundColor",
          color: "blue",
        });
        await expect.element(blue).toBeVisible();
        await expect.poll(unchecked).toBeNull();
        const red = page.getByText("Red", { exact: true });
        await expect.element(red).toHaveLength(1);
        await red.click();
        expect(editor.getTextCursorPosition().block.id).toBe("outside");
        expect(
          rootNode.querySelectorAll(
            `[data-id="${id}"] td[${colorAttribute}="red"]`,
          ),
        ).toHaveLength(1);
        expect(
          rootNode.querySelector(`${target} td[${colorAttribute}="red"]`)
            ?.textContent,
        ).toContain("Merged");

        await openCellMenu();
        await split.click();
        expect(editor.getTextCursorPosition().block.id).toBe("outside");
        expect(rootNode.querySelectorAll(`${target} > td`)).toHaveLength(2);
        await openCellMenu();
        await expect.element(colors).toBeVisible();
        await expect.element(split).not.toBeInTheDocument();
        rerender({ editable: false });
        await expect.element(colors).not.toBeInTheDocument();
        expect(rootNode.querySelector(".bn-table-cell-handle")).toBeNull();
        rerender({ editable: true });

        expect(editor.getBlock(otherId)).toEqual(otherTable);
        expect(editor.getBlock("rich-list")).toEqual(originalList);
      },
    );
  });
  describe.each(tableTypes)("%s", (type) => {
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
      const initialContent = tableDocument(
        type,
        options.merged ? "colspan" : "small",
      );
      const result = await setupEditor({
        schema,
        initialContent,
        tables: {
          splitCells: options.splitCells ?? true,
          cellTextColor: options.cellTextColor ?? true,
          cellBackgroundColor: options.cellBackgroundColor ?? true,
        },
        props: viewProps,
        children: <TableCellButton />,
      });
      await page.getByRole("cell", { name: "A", exact: true }).hover();
      const button = page.getByRole("button");
      if (
        options.cellTextColor !== false ||
        options.cellBackgroundColor !== false
      ) {
        await expect.element(button).toBeVisible();
      }
      return { ...result, button };
    }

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
          await expect.element(page.getByRole("menu")).toBeVisible();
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
      it("hides in read-only mode", async ({ setupEditor, page }) => {
        const { button, rerender } = await mount(setupEditor, page);
        rerender({ editable: false });
        await expect.element(button).not.toBeInTheDocument();
        rerender({ editable: true });
        await page.getByRole("cell", { name: "D", exact: true }).hover();
        await expect.element(button).toBeVisible();
      });
    });
    describe("integration", () => {
      it("freezes the targeted cell until dismissal", async ({
        setupEditor,
        page,
        pressKey,
      }) => {
        const { editor, button } = await mount(setupEditor, page);
        const extension = editor.getExtension(TableHandlesExtension);
        assert(extension);
        await button.click();
        await page.getByRole("cell", { name: "D", exact: true }).hover();
        expect(extension.store.state).toMatchObject({
          kind: "menu",
          cell: { row: 0, col: 0 },
        });
        await pressKey("Escape");
        await page.getByRole("cell", { name: "C", exact: true }).hover();
        await expect
          .poll(() => extension.store.state)
          .toMatchObject({ kind: "hover", cell: { row: 1, col: 0 } });
      });
      it("splits a merged cell without changing its text or other rows", async ({
        setupEditor,
        page,
      }) => {
        const { editor, button } = await mount(setupEditor, page, {
          merged: true,
        });
        const original = editor.getBlock("table");
        assert(original?.type === type);
        const other = editor.getBlock("after");
        await button.click();
        await page
          .getByRole("menuitem", { name: "Split cell", exact: true })
          .click();
        const table = editor.getBlock("table");
        assert(table?.type === type);
        const first = original.content.rows[0].cells[0];
        assert(!Array.isArray(first));
        expect(table.content.rows[0].cells).toEqual([
          {
            ...first,
            props: {
              ...first.props,
              colspan: 1,
            },
          },
          emptyCell(type),
        ]);
        expect(table.content.rows[1]).toEqual(original.content.rows[1]);
        expect(editor.getBlock("after")).toEqual(other);
      });
      it.for(["textColor", "backgroundColor"] as const)(
        "changes only the targeted cell's %s",
        async (color, { setupEditor, page }) => {
          const { editor, button } = await mount(setupEditor, page);
          const original = editor.getBlock("table");
          assert(original?.type === type);
          await button.click();
          await page
            .getByRole("menuitem", { name: "Colors", exact: true })
            .hover();
          await page
            .getByRole("menuitem", { name: "Gray" })
            .nth(color === "textColor" ? 0 : 1)
            .click();
          const first = original.content.rows[0].cells[0];
          assert(!Array.isArray(first));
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
      it("tracks the unnamed cell menu trigger (#3208)", async ({
        setupEditor,
        page,
      }) => {
        const { button } = await mount(setupEditor, page);
        await expect.element(button).toHaveAccessibleName("");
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
      it("checks the closed trigger", async ({ setupEditor, page, runAxe }) => {
        const { button } = await mount(setupEditor, page);
        expect((await runAxe(button)).violations).toMatchObject([
          { id: "button-name", nodes: [expect.anything()] },
          { id: "target-size", nodes: [expect.anything()] },
        ]);
      });
      it("checks the open cell menu", async ({ setupEditor, page, runAxe }) => {
        const { button } = await mount(setupEditor, page, { merged: true });
        await button.click();
        const menu = page.getByRole("menu");
        await expect.element(menu).toBeVisible();
        expect((await runAxe(menu)).violations).toMatchObject(menuViolations);
      });
      it("checks the color submenu", async ({ setupEditor, page, runAxe }) => {
        const { button } = await mount(setupEditor, page);
        await button.click();
        const colors = page.getByRole("menuitem", {
          name: "Colors",
          exact: true,
        });
        await expect.element(colors).toBeVisible();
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
        await expect.element(page.getByRole("cell")).toHaveLength(4);
        await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
      });
    });
  });
});
