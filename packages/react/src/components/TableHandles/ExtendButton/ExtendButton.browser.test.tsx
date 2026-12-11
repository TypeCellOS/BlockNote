import {
  BlockNoteSchema,
  EMPTY_CELL_HEIGHT,
  EMPTY_CELL_WIDTH,
} from "@blocknote/core";
import { assert, describe, expect } from "vite-plus/test";
import { blockTable } from "../../../../../core/src/blocks/block-table.js";
import { defaultBlockSpecs } from "../../../../../core/src/blocks/defaultBlocks.js";

const schema = BlockNoteSchema.create({
  blockSpecs: { ...defaultBlockSpecs, blockTable },
});

const initialContent = [
  {
    id: "simple",
    type: "table",
    content: {
      type: "tableContent",
      rows: [{ cells: ["A", "B"] }, { cells: ["C", "D"] }],
    },
  },
  {
    id: "rich",
    type: "blockTable",
    content: {
      type: "blockTableContent",
      rows: [
        ["A", "B"],
        ["C", "D"],
      ].map((row, r) => ({
        cells: row.map((text, c) => ({
          type: "blockTableCell" as const,
          content: [{ id: `cell-${r}-${c}`, content: text }],
        })),
      })),
    },
  },
] satisfies (typeof schema.PartialBlock)[];

describe("ExtendButton", () => {
  describe("integration", () => {
    it.for([
      { id: "simple", axis: "rows", dir: "ltr" },
      { id: "rich", axis: "rows", dir: "ltr" },
      { id: "rich", axis: "columns", dir: "rtl" },
    ] as const)(
      "clicks and live-resizes $id $axis in $dir and records undo",
      async (
        { id, axis, dir },
        { setupEditor, page, positionalMouse, onTestFinished },
      ) => {
        const { editor, rootNode } = await setupEditor({
          schema,
          initialContent,
          props: { dir },
        });
        const other = editor.getBlock(id === "simple" ? "rich" : "simple");
        const table = () =>
          rootNode.querySelector<HTMLTableElement>(`[data-id="${id}"] table`)!;
        const extent = () =>
          axis === "rows" ? table().rows.length : table().rows[0].cells.length;
        const edge = () =>
          rootNode.querySelector(`.bn-extend-button-add-remove-${axis}`);
        const hoverLastCell = async () => {
          const rows = table().rows;
          const cells = rows[rows.length - 1].cells;
          const rect = cells[cells.length - 1].getBoundingClientRect();
          await positionalMouse({
            type: "move",
            x: rect.x + rect.width / 2,
            y: rect.y + rect.height / 2,
          });
          await expect.poll(edge).not.toBeNull();
          await expect.element(page.elementLocator(edge()!)).toBeVisible();
        };

        await hoverLastCell();
        await page.elementLocator(edge()!).click();
        expect(extent()).toBe(3);

        await hoverLastCell();
        const rect = edge()!.getBoundingClientRect();
        const startX = rect.x + rect.width / 2;
        const startY = rect.y + rect.height / 2;
        const owner = "table-edge";
        onTestFinished(() => positionalMouse({ type: "cancel", owner }));
        await positionalMouse(
          { type: "move", x: startX, y: startY },
          { type: "down", owner },
        );
        const move = (offset: number) =>
          positionalMouse({
            type: "move",
            owner,
            x:
              startX +
              (axis === "columns"
                ? offset * EMPTY_CELL_WIDTH * (dir === "rtl" ? -1 : 1)
                : 0),
            y: startY + (axis === "rows" ? offset * EMPTY_CELL_HEIGHT : 0),
          });

        await move(0.25);
        expect(extent()).toBe(3);
        await move(1);
        expect(extent()).toBe(4);
        await move(2);
        expect(extent()).toBe(5);
        await move(-1);
        expect(extent()).toBe(2);
        await move(-2);
        expect(extent()).toBe(2);
        expect(editor.getBlock("cell-1-1")).toMatchObject({
          content: [{ type: "text", text: "D" }],
        });
        await move(1);
        expect(extent()).toBe(4);
        await positionalMouse({ type: "up", owner });
        await expect
          .poll(() => edge()?.classList.contains("bn-extend-button-editing"))
          .toBe(false);
        expect(extent()).toBe(4);
        assert(editor.undo());
        expect(extent()).toBeLessThan(4);
        expect(editor.getBlock(other!.id)).toEqual(other);
      },
    );

    it("keeps an existing empty row when reversing a vetoed edge resize", async ({
      setupEditor,
      page,
      positionalMouse,
      onTestFinished,
    }) => {
      const { editor, rootNode } = await setupEditor({
        initialContent: [
          {
            id: "grid",
            type: "table",
            content: {
              type: "tableContent",
              rows: [{ cells: ["A"] }, { cells: [""] }],
            },
          },
        ],
      });
      const rows = () => rootNode.querySelectorAll('[data-id="grid"] tr');
      const cell = rows()[1].getBoundingClientRect();
      await positionalMouse({
        type: "move",
        x: cell.x + cell.width / 2,
        y: cell.y + cell.height / 2,
      });
      const edge = () =>
        rootNode.querySelector(".bn-extend-button-add-remove-rows");
      await expect.poll(edge).not.toBeNull();
      await expect.element(page.elementLocator(edge()!)).toBeVisible();
      const button = edge()!.getBoundingClientRect();
      const x = button.x + button.width / 2;
      const y = button.y + button.height / 2;
      const owner = "table-edge-veto";
      onTestFinished(() => positionalMouse({ type: "cancel", owner }));
      let vetoed = false;
      const allowChanges = editor.onBeforeChange(({ tr }) => {
        if (tr.docChanged) {
          vetoed = true;
          return false;
        }
        return true;
      });
      onTestFinished(allowChanges);
      await positionalMouse(
        { type: "move", x, y },
        { type: "down", owner },
        { type: "move", x, y: y + EMPTY_CELL_HEIGHT, owner },
      );
      expect(vetoed).toBe(true);
      expect(rows()).toHaveLength(2);
      allowChanges();

      await positionalMouse(
        { type: "move", x, y, owner },
        { type: "up", owner },
      );

      expect(rows()).toHaveLength(2);
    });

    it("keeps live changes on cancellation and checks the current rich cell content", async ({
      setupEditor,
      page,
      positionalMouse,
      onTestFinished,
    }) => {
      const { editor, rootNode } = await setupEditor({
        schema,
        initialContent,
      });
      const table = () =>
        rootNode.querySelector<HTMLTableElement>('[data-id="rich"] table')!;
      const edge = () =>
        rootNode.querySelector(".bn-extend-button-add-remove-rows");
      const cell = table().rows[1].cells[0].getBoundingClientRect();
      await positionalMouse({
        type: "move",
        x: cell.x + cell.width / 2,
        y: cell.y + cell.height / 2,
      });
      await expect.poll(edge).not.toBeNull();
      await expect.element(page.elementLocator(edge()!)).toBeVisible();
      const button = edge()!.getBoundingClientRect();
      const x = button.x + button.width / 2;
      const y = button.y + button.height / 2;
      const owner = "table-edge-external-edit";
      onTestFinished(() => positionalMouse({ type: "cancel", owner }));
      await positionalMouse(
        { type: "move", x, y },
        { type: "down", owner },
        { type: "move", x, y: y + EMPTY_CELL_HEIGHT, owner },
      );
      expect(table().rows.length).toBe(3);

      const rich = editor.getBlock("rich");
      assert(rich?.type === "blockTable");
      const changedCell = rich.content.rows[2].cells[0].content[0];
      editor.updateBlock(changedCell, { content: "Arrived while dragging" });
      await positionalMouse({ type: "move", x, y, owner });
      expect(table().rows.length).toBe(3);
      expect(table().rows[2].cells[0].textContent).toBe(
        "Arrived while dragging",
      );

      await positionalMouse({
        type: "move",
        x,
        y: y + 2 * EMPTY_CELL_HEIGHT,
        owner,
      });
      expect(table().rows.length).toBe(4);
      await positionalMouse({ type: "cancel", owner });
      await expect
        .poll(() => !!edge()?.classList.contains("bn-extend-button-editing"))
        .toBe(false);
      await positionalMouse({
        type: "move",
        x,
        y: y + 2 * EMPTY_CELL_HEIGHT,
      });
      expect(table().rows.length).toBe(4);
      expect(table().rows[2].cells[0].textContent).toBe(
        "Arrived while dragging",
      );
    });
  });
});
