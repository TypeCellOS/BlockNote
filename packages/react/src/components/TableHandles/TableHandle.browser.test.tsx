import { type PartialBlock, mapTableCell } from "@blocknote/core";
import { TableHandlesExtension } from "@blocknote/core/extensions";
import { assert, describe, expect, vi } from "vite-plus/test";
import type { BrowserContext } from "../../../../../tests/src/fixtures/editor.js";
import { TableHandle } from "./TableHandle.js";

const viewProps = {
  tableHandles: false,
  sideMenu: false,
  formattingToolbar: false,
  linkToolbar: false,
  slashMenu: false,
};
const initialContent: PartialBlock[] = [
  { id: "before", type: "paragraph", content: "Before" },
  {
    id: "table",
    type: "table",
    content: {
      type: "tableContent",
      columnWidths: [130, 170, 210],
      rows: [
        { cells: ["A", "B", "C"] },
        { cells: ["D", "E", "F"] },
        { cells: ["G", "H", "I"] },
      ],
    },
  },
  { id: "after", type: "paragraph", content: "After" },
];

async function mount(
  setupEditor: BrowserContext["setupEditor"],
  page: BrowserContext["page"],
  orientation: "row" | "column",
  options: {
    headers?: boolean;
    cellTextColor?: boolean;
    cellBackgroundColor?: boolean;
  } = {},
) {
  const hideOtherElements = vi.fn();
  const result = await setupEditor({
    initialContent,
    tables: {
      headers: true,
      cellTextColor: true,
      cellBackgroundColor: true,
      splitCells: true,
      ...options,
    },
    props: viewProps,
    children: (
      <TableHandle
        orientation={orientation}
        hideOtherElements={hideOtherElements}
      />
    ),
  });
  await page.getByRole("cell", { name: "A", exact: true }).hover();
  const handle = page.getByRole("button");
  await expect.element(handle).toBeVisible();
  const extension = result.editor.getExtension(TableHandlesExtension);
  assert(extension);
  return { ...result, handle, extension, hideOtherElements };
}

describe("TableHandle", () => {
  describe("unit", () => {
    it("only renders after a table has been targeted", async ({
      setupEditor,
      page,
    }) => {
      await setupEditor({
        initialContent,
        props: viewProps,
        children: (
          <TableHandle orientation="row" hideOtherElements={() => {}} />
        ),
      });
      await expect.element(page.getByRole("button")).not.toBeInTheDocument();
      await page.getByRole("cell", { name: "A", exact: true }).hover();
      await expect.element(page.getByRole("button")).toBeVisible();
    });

    it.for(["row", "column"] as const)(
      "offers the %s actions and only the matching first-line header",
      async (orientation, { setupEditor, page, pressKey }) => {
        const { handle } = await mount(setupEditor, page, orientation);
        await handle.click();
        const names =
          orientation === "row"
            ? [
                "Delete row",
                "Add row above",
                "Add row below",
                "Header row",
                "Colors",
              ]
            : [
                "Delete column",
                "Add column left",
                "Add column right",
                "Header column",
                "Colors",
              ];
        expect(
          Array.from(
            page
              .getByRole("menu")
              .element()
              .querySelectorAll('[role="menuitem"]'),
            (item) => item.textContent?.trim(),
          ),
        ).toEqual(names);
        await pressKey("Escape");
        await page.getByRole("cell", { name: "E", exact: true }).hover();
        await handle.click();
        await expect
          .element(page.getByRole("menuitem", { name: /Header/ }))
          .not.toBeInTheDocument();
      },
    );

    it("omits disabled header and color features", async ({
      setupEditor,
      page,
    }) => {
      const { handle } = await mount(setupEditor, page, "row", {
        headers: false,
        cellTextColor: false,
        cellBackgroundColor: false,
      });
      await handle.click();
      await expect.element(page.getByRole("menuitem")).toHaveLength(3);
      await expect
        .element(page.getByRole("menuitem", { name: "Colors", exact: true }))
        .not.toBeInTheDocument();
      await expect
        .element(
          page.getByRole("menuitem", { name: "Header row", exact: true }),
        )
        .not.toBeInTheDocument();
    });

    it.for(["row", "column"] as const)(
      "disables %s dragging when a cell spans that axis",
      async (orientation, { setupEditor, page }) => {
        const { editor, handle } = await mount(setupEditor, page, orientation);
        await expect.element(handle).toHaveAttribute("draggable", "true");
        editor.updateBlock("table", {
          type: "table",
          content: {
            type: "tableContent",
            rows:
              orientation === "column"
                ? [
                    {
                      cells: [
                        {
                          type: "tableCell",
                          props: { colspan: 2 },
                          content: "Merged",
                        },
                        { type: "tableCell", content: "C" },
                      ],
                    },
                    { cells: ["D", "E", "F"] },
                  ]
                : [
                    {
                      cells: [
                        {
                          type: "tableCell",
                          props: { rowspan: 2 },
                          content: "Merged",
                        },
                        { type: "tableCell", content: "B" },
                      ],
                    },
                    { cells: ["E"] },
                  ],
          },
        });
        await page.getByRole("cell", { name: "Merged", exact: true }).hover();
        await expect.element(handle).toHaveAttribute("draggable", "false");
        await expect
          .element(handle)
          .toHaveClass(/bn-table-handle-not-draggable/);
        // A merged cell can still be managed through its menu.
        await handle.click();
        await expect.element(page.getByRole("menu")).toBeVisible();
      },
    );

    // TODO: TableHandle does not gate standalone rendering on editability.
    it.skip("hides in read-only mode and responds to editability changes", async ({
      setupEditor,
      page,
    }) => {
      const { handle, rerender } = await mount(setupEditor, page, "row");
      rerender({ editable: false });
      await expect.element(handle).not.toBeInTheDocument();
      rerender({ editable: true });
      await page.getByRole("cell", { name: "A", exact: true }).hover();
      await expect.element(handle).toBeVisible();
    });
  });

  describe("integration", () => {
    it("freezes the target while its menu is open and releases it on dismissal", async ({
      setupEditor,
      page,
      pressKey,
    }) => {
      const { handle, extension, hideOtherElements } = await mount(
        setupEditor,
        page,
        "row",
      );
      await handle.click();
      expect(hideOtherElements).toHaveBeenLastCalledWith(true);
      await page.getByRole("cell", { name: "I", exact: true }).hover();
      expect(extension.store.state).toMatchObject({ rowIndex: 0, colIndex: 0 });
      await pressKey("Escape");
      expect(hideOtherElements).toHaveBeenLastCalledWith(false);
      await page.getByRole("cell", { name: "E", exact: true }).hover();
      await expect
        .poll(() => extension.store.state)
        .toMatchObject({ rowIndex: 1, colIndex: 1 });
    });

    it.for([
      { orientation: "row", name: "Add row above", index: 0 },
      { orientation: "row", name: "Add row below", index: 1 },
      { orientation: "column", name: "Add column left", index: 0 },
      { orientation: "column", name: "Add column right", index: 1 },
    ] as const)(
      "$name inserts beside the target without changing other cells",
      async ({ orientation, name, index }, { setupEditor, page }) => {
        const { editor, handle } = await mount(setupEditor, page, orientation);
        const before = editor.document;
        const table = editor.getBlock("table");
        assert(table?.type === "table");
        await handle.click();
        await page.getByRole("menuitem", { name, exact: true }).click();
        const updated = editor.getBlock("table");
        assert(updated?.type === "table");
        if (orientation === "row") {
          expect(updated.content.rows).toHaveLength(4);
          expect(
            updated.content.rows[index].cells.map(
              (cell) => mapTableCell(cell).content,
            ),
          ).toEqual([[], [], []]);
          expect(updated.content.rows.filter((_, i) => i !== index)).toEqual(
            table.content.rows,
          );
        } else {
          expect(
            updated.content.rows
              .map((row) => row.cells[index])
              .map((cell) => mapTableCell(cell).content),
          ).toEqual([[], [], []]);
          expect(
            updated.content.rows.map((row) => ({
              ...row,
              cells: row.cells.filter((_, i) => i !== index),
            })),
          ).toEqual(table.content.rows);
        }
        expect(editor.document.filter((block) => block.id !== "table")).toEqual(
          before.filter((block) => block.id !== "table"),
        );
      },
    );

    it.for(["row", "column"] as const)(
      "deletes only the targeted %s",
      async (orientation, { setupEditor, page }) => {
        const { editor, handle } = await mount(setupEditor, page, orientation);
        await page.getByRole("cell", { name: "E", exact: true }).hover();
        const before = editor.document;
        const table = editor.getBlock("table");
        assert(table?.type === "table");
        await handle.click();
        await page
          .getByRole("menuitem", {
            name: orientation === "row" ? "Delete row" : "Delete column",
            exact: true,
          })
          .click();
        const updated = editor.getBlock("table");
        assert(updated?.type === "table");
        expect(updated.content.rows).toEqual(
          orientation === "row"
            ? table.content.rows.filter((_, i) => i !== 1)
            : table.content.rows.map((row) => ({
                ...row,
                cells: row.cells.filter((_, i) => i !== 1),
              })),
        );
        expect(editor.document.filter((block) => block.id !== "table")).toEqual(
          before.filter((block) => block.id !== "table"),
        );
      },
    );

    it.for(["row", "column"] as const)(
      "toggles the %s header without changing cell content",
      async (orientation, { setupEditor, page }) => {
        const { editor, handle } = await mount(setupEditor, page, orientation);
        const table = editor.getBlock("table");
        assert(table?.type === "table");
        for (const header of [1, undefined]) {
          await page.getByText("A", { exact: true }).hover();
          await handle.click();
          await page
            .getByRole("menuitem", {
              name: orientation === "row" ? "Header row" : "Header column",
              exact: true,
            })
            .click();
          const updated = editor.getBlock("table");
          assert(updated?.type === "table");
          expect(updated.content).toEqual({
            ...table.content,
            [orientation === "row" ? "headerRows" : "headerCols"]: header,
          });
        }
      },
    );

    it.for([
      { orientation: "row", color: "textColor" },
      { orientation: "row", color: "backgroundColor" },
      { orientation: "column", color: "textColor" },
      { orientation: "column", color: "backgroundColor" },
    ] as const)(
      "changes $color only in the targeted $orientation",
      async ({ orientation, color }, { setupEditor, page }) => {
        const { editor, handle } = await mount(setupEditor, page, orientation);
        await page.getByRole("cell", { name: "E", exact: true }).hover();
        const table = editor.getBlock("table");
        assert(table?.type === "table");
        await handle.click();
        await page
          .getByRole("menuitem", { name: "Colors", exact: true })
          .hover();
        await page
          .getByRole("menuitem", { name: "Gray" })
          .nth(color === "textColor" ? 0 : 1)
          .click();
        const updated = editor.getBlock("table");
        assert(updated?.type === "table");
        expect(updated.content.rows).toEqual(
          table.content.rows.map((row, r) => ({
            ...row,
            cells: row.cells.map((cell, c) => {
              const mapped = mapTableCell(cell);
              return (orientation === "row" ? r : c) === 1
                ? { ...mapped, props: { ...mapped.props, [color]: "gray" } }
                : cell;
            }),
          })),
        );
      },
    );

    it.for(["row", "column"] as const)(
      "drags a %s to a new position and releases drag state",
      async (orientation, { setupEditor, page, positionalMouse }) => {
        const { editor, handle, extension, hideOtherElements } = await mount(
          setupEditor,
          page,
          orientation,
        );
        const original = editor.getBlock("table");
        assert(original?.type === "table");
        const start = handle.element().getBoundingClientRect();
        const end = page
          .getByRole("cell", { name: "I", exact: true })
          .element()
          .getBoundingClientRect();
        await positionalMouse(
          {
            type: "move",
            x: start.x + start.width / 2,
            y: start.y + start.height / 2,
          },
          { type: "down" },
          {
            type: "move",
            x: start.x + start.width / 2 + 10,
            y: start.y + start.height / 2,
            steps: 5,
          },
          { type: "move", x: end.right - 5, y: end.bottom - 5, steps: 10 },
          { type: "move", x: end.right - 4, y: end.bottom - 4 },
          { type: "up" },
        );
        await expect
          .poll(() => editor.getBlock("table"))
          .toEqual({
            ...original,
            content: {
              ...original.content,
              rows:
                orientation === "row"
                  ? [
                      original.content.rows[1],
                      original.content.rows[2],
                      original.content.rows[0],
                    ]
                  : original.content.rows.map((row) => ({
                      ...row,
                      cells: [row.cells[1], row.cells[2], row.cells[0]],
                    })),
              columnWidths:
                orientation === "row"
                  ? original.content.columnWidths
                  : [170, 210, 130],
            },
          });
        expect(extension.store.state?.draggingState).toBeUndefined();
        expect(hideOtherElements).toHaveBeenLastCalledWith(false);
        await expect
          .element(handle)
          .not.toHaveClass(/bn-table-handle-dragging/);
        await page.getByRole("cell", { name: "E", exact: true }).hover();
        await handle.click();
        await expect.element(page.getByRole("menu")).toBeVisible();
      },
    );
  });

  describe("aria", () => {
    // TODO: TableHandle does not pass an accessible label to its root.
    it.skip.for(["row", "column"] as const)(
      "gives the %s trigger an accessible name",
      async (orientation, { setupEditor, page }) => {
        const { handle } = await mount(setupEditor, page, orientation);
        await expect.element(handle).toHaveAccessibleName(/\S/);
      },
    );
    it("exposes the trigger's menu relationship", async ({
      setupEditor,
      page,
    }) => {
      const { handle } = await mount(setupEditor, page, "row");
      await expect.element(handle).toHaveAttribute("aria-haspopup", "menu");
      await expect.element(handle).toHaveAttribute("aria-expanded", "false");
      await handle.click();
      const menu = page.getByRole("menu");
      await expect.element(menu).toBeVisible();
      await expect.element(handle).toHaveAttribute("aria-expanded", "true");
      expect(handle.element().getAttribute("aria-controls")).toBe(
        menu.element().id,
      );
    });
  });
  describe("axe", () => {
    // TODO: The default handle fails axe button-name (missing label).
    it.skip("checks the closed handle", async ({
      setupEditor,
      page,
      runAxe,
    }) => {
      const { handle } = await mount(setupEditor, page, "row");
      expect((await runAxe(handle)).violations).toEqual([]);
    });
    // TODO: Mantine inserts div[tabindex] under role=menu (aria-required-children).
    it.skip("checks the open menu", async ({ setupEditor, page, runAxe }) => {
      const { handle } = await mount(setupEditor, page, "row");
      await handle.click();
      const menu = page.getByRole("menu");
      await expect.element(menu).toBeVisible();
      expect((await runAxe(menu)).violations).toEqual([]);
    });
    it("checks the color submenu", async ({ setupEditor, page, runAxe }) => {
      const { handle } = await mount(setupEditor, page, "row");
      await handle.click();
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
    it("can be reached with Tab and shows a focus indicator", async ({
      setupEditor,
      page,
      pressKey,
      captureFocusOutline,
    }) => {
      const { editor, handle } = await mount(setupEditor, page, "row");
      editor.focus();
      const compare = captureFocusOutline(handle);
      await pressKey("Tab");
      await expect.element(handle).toHaveFocus();
      await compare();
    });
    it.for(["Enter", "Space"])(
      "opens with %s and dismisses with Escape",
      async (key, { setupEditor, page, pressKey }) => {
        const { handle } = await mount(setupEditor, page, "row");
        handle.element().focus();
        await pressKey(key);
        await expect.element(page.getByRole("menu")).toBeVisible();
        await pressKey("ArrowDown");
        await expect
          .element(
            page.getByRole("menuitem", { name: "Delete row", exact: true }),
          )
          .toHaveFocus();
        await pressKey("Escape");
        await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
        await expect.element(handle).toHaveFocus();
      },
    );
    it("navigates into the color submenu and activates a choice", async ({
      setupEditor,
      page,
      pressKey,
    }) => {
      const { handle } = await mount(setupEditor, page, "row");
      handle.element().focus();
      await pressKey("Enter");
      await expect.element(page.getByRole("menu")).toBeVisible();
      await pressKey("ArrowDown");
      await expect
        .element(
          page.getByRole("menuitem", { name: "Delete row", exact: true }),
        )
        .toHaveFocus();
      await pressKey("ArrowUp");
      await expect
        .element(page.getByRole("menuitem", { name: "Colors", exact: true }))
        .toHaveFocus();
      await pressKey("ArrowRight");
      const gray = page.getByRole("menuitem", { name: "Gray" }).first();
      await expect
        .element(page.getByRole("menuitem", { name: "Auto" }).first())
        .toHaveFocus();
      await pressKey("ArrowDown");
      await expect.element(gray).toHaveFocus();
      await pressKey("Enter");
      await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
    });
  });
});
