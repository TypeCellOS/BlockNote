import { BlockNoteSchema } from "@blocknote/core";
import { TableBehaviorExtension } from "@blocknote/core/extensions";
import { assert, describe, expect } from "vite-plus/test";
import { blockTable } from "../../../../core/src/blocks/block-table.js";
import { defaultBlockSpecs } from "../../../../core/src/blocks/defaultBlocks.js";

const schema = BlockNoteSchema.create({
  blockSpecs: { ...defaultBlockSpecs, blockTable },
});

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
        behavior.setCellColor({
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
        if (id === "rich") {
          const table = editor.getBlock(id);
          assert(table?.type === "blockTable");
          const filler = table.content.rows[1].cells[1].content[0];
          expect(filler).toMatchObject({
            id: expect.any(String),
            type: "paragraph",
          });
          editor.setTextCursorPosition(filler.id);
          expect(editor.getTextCursorPosition().block.id).toBe(filler.id);
        }
      },
    );
  });
});
