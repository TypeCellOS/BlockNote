import {
  schema,
  tableDocument,
  tableTypes,
  viewProps,
  emptyCell,
} from "../tableFixtures.js";
import { EMPTY_CELL_HEIGHT, EMPTY_CELL_WIDTH } from "@blocknote/core";
import { TableHandlesExtension } from "@blocknote/core/extensions";
import { assert, describe, expect } from "vite-plus/test";
import type { BrowserContext } from "../../../../../../tests/src/fixtures/editor.js";
import { ExtendButton } from "./ExtendButton.js";

describe("ExtendButton", () => {
  describe("integration", () => {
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

    it.for([
      { id: "simple", axis: "rows", dir: "ltr" },
      { id: "rich", axis: "rows", dir: "ltr" },
      { id: "simple", axis: "columns", dir: "ltr" },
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
  describe.each(tableTypes)("%s", (type) => {
    const initialContent = tableDocument(type);
    async function mount(
      setupEditor: BrowserContext["setupEditor"],
      page: BrowserContext["page"],
      orientation: "addOrRemoveRows" | "addOrRemoveColumns",
      dir: "ltr" | "rtl" = "ltr",
    ) {
      const result = await setupEditor({
        schema,
        initialContent,
        props: { ...viewProps, dir },
        children: <ExtendButton orientation={orientation} />,
      });
      await page.getByRole("cell", { name: "D", exact: true }).hover();
      const button = page.getByRole("button");
      await expect.element(button).toBeVisible();
      return { ...result, button };
    }

    describe("unit", () => {
      it("hides in read-only mode and responds to editability changes", async ({
        setupEditor,
        page,
      }) => {
        const { rerender, button } = await mount(
          setupEditor,
          page,
          "addOrRemoveRows",
        );
        rerender({ editable: false });
        await expect.element(button).not.toBeInTheDocument();
        rerender({ editable: true });
        await page.getByRole("cell", { name: "D", exact: true }).hover();
        await expect.element(button).toBeVisible();
      });
      it.for(["addOrRemoveRows", "addOrRemoveColumns"] as const)(
        "is idle before dragging: %s",
        async (orientation, { setupEditor, page }) => {
          const { button } = await mount(setupEditor, page, orientation);
          await expect
            .element(button)
            .not.toHaveClass(/bn-extend-button-editing/);
        },
      );
    });
    describe("integration", () => {
      it.for(["addOrRemoveRows", "addOrRemoveColumns"] as const)(
        "adds exactly one empty line when clicked: %s",
        async (orientation, { setupEditor, page }) => {
          const { editor, button } = await mount(
            setupEditor,
            page,
            orientation,
          );
          const before = editor.getBlock("table");
          assert(before?.type === type);
          const other = editor.getBlock("after");
          await button.click();
          const after = editor.getBlock("table");
          assert(after?.type === type);
          expect(after.content.rows).toEqual(
            orientation === "addOrRemoveRows"
              ? [
                  ...before.content.rows,
                  { cells: [emptyCell(type), emptyCell(type)] },
                ]
              : before.content.rows.map((row) => ({
                  ...row,
                  cells: [...row.cells, emptyCell(type)],
                })),
          );
          expect(editor.getBlock("after")).toEqual(other);
        },
      );

      it.for([
        { orientation: "addOrRemoveRows", dir: "ltr" },
        { orientation: "addOrRemoveColumns", dir: "ltr" },
        { orientation: "addOrRemoveColumns", dir: "rtl" },
      ] as const)(
        "drags to grow and shrink without removing populated cells: $orientation $dir",
        async (
          { orientation, dir },
          { setupEditor, page, positionalMouse, onTestFinished },
        ) => {
          const { editor, button } = await mount(
            setupEditor,
            page,
            orientation,
            dir,
          );
          const before = editor.getBlock("table");
          assert(before?.type === type);
          const other = editor.getBlock("after");
          const extension = editor.getExtension(TableHandlesExtension);
          assert(extension);
          const box = button.element().getBoundingClientRect();
          const x = box.x + box.width / 2;
          const y = box.y + box.height / 2;
          const dx =
            orientation === "addOrRemoveColumns"
              ? EMPTY_CELL_WIDTH * (dir === "rtl" ? -1 : 1)
              : 0;
          const dy = orientation === "addOrRemoveRows" ? EMPTY_CELL_HEIGHT : 0;
          const owner = "table-edge-resize";
          onTestFinished(() => positionalMouse({ type: "cancel", owner }));
          await positionalMouse(
            { type: "move", x, y },
            { type: "down", owner },
          );
          expect(extension.store.state?.kind).toBe("resize");
          await positionalMouse({
            type: "move",
            x: x + dx * 2,
            y: y + dy * 2,
            steps: 10,
          });
          const expanded = editor.getBlock("table");
          assert(expanded?.type === type);
          expect(expanded.content.rows).toEqual(
            orientation === "addOrRemoveRows"
              ? [
                  ...before.content.rows,
                  { cells: [emptyCell(type), emptyCell(type)] },
                  { cells: [emptyCell(type), emptyCell(type)] },
                ]
              : before.content.rows.map((row) => ({
                  ...row,
                  cells: [...row.cells, emptyCell(type), emptyCell(type)],
                })),
          );
          // Shrink back to the original edge, then try to cross populated cells.
          await positionalMouse({ type: "move", x, y, steps: 10 });
          expect(editor.getBlock("table")).toEqual(before);
          await positionalMouse(
            { type: "move", x: x - dx, y: y - dy, steps: 5 },
            { type: "up" },
          );
          expect(editor.getBlock("table")).toEqual(before);
          // Released mouse movements must no longer resize the table or freeze hover.
          await page.getByRole("cell", { name: "A", exact: true }).hover();
          await expect
            .poll(() => extension.store.state)
            .toMatchObject({ kind: "hover", cell: { row: 0, col: 0 } });
          expect(editor.getBlock("table")).toEqual(before);
          expect(editor.getBlock("after")).toEqual(other);
          await page.getByRole("cell", { name: "D", exact: true }).hover();
          await button.click();
          const afterClick = editor.getBlock("table");
          assert(afterClick?.type === type);
          expect(
            orientation === "addOrRemoveRows"
              ? afterClick.content.rows.length
              : afterClick.content.rows[0].cells.length,
          ).toBe(3);
        },
      );
    });
    describe("aria", () => {
      it.for(["addOrRemoveRows", "addOrRemoveColumns"] as const)(
        "tracks the unnamed %s control (#3208)",
        async (orientation, { setupEditor, page }) => {
          const { button } = await mount(setupEditor, page, orientation);
          await expect.element(button).toHaveAccessibleName("");
        },
      );
    });
    describe("axe", () => {
      it.for(["addOrRemoveRows", "addOrRemoveColumns"] as const)(
        "checks %s",
        async (orientation, { setupEditor, page, runAxe }) => {
          const { button } = await mount(setupEditor, page, orientation);
          // https://github.com/TypeCellOS/BlockNote/issues/3208
          const { violations } = await runAxe(button);
          expect(violations.map(({ id }) => id)).toEqual(
            orientation === "addOrRemoveRows"
              ? ["button-name"]
              : ["button-name", "target-size"],
          );
        },
      );
    });
    describe("keyboard", () => {
      it.for(["addOrRemoveRows", "addOrRemoveColumns"] as const)(
        "can focus %s with Tab and shows an indicator",
        async (
          orientation,
          { setupEditor, page, pressKey, captureFocusOutline },
        ) => {
          const { editor, button } = await mount(
            setupEditor,
            page,
            orientation,
          );
          // Tab within a table navigates cells; start outside the table.
          editor.setTextCursorPosition("before", "end");
          editor.focus();
          const compare = captureFocusOutline(button);
          await pressKey("Tab");
          await expect.element(button).toHaveFocus();
          await compare();
        },
      );
      it.for([
        { orientation: "addOrRemoveRows", key: "Enter" },
        { orientation: "addOrRemoveRows", key: "Space" },
        { orientation: "addOrRemoveColumns", key: "Enter" },
        { orientation: "addOrRemoveColumns", key: "Space" },
      ] as const)(
        "activates $orientation with $key",
        async ({ orientation, key }, { setupEditor, page, pressKey }) => {
          const { editor, button } = await mount(
            setupEditor,
            page,
            orientation,
          );
          // Tab within a table navigates cells; start outside the table.
          editor.setTextCursorPosition("before", "end");
          editor.focus();
          await pressKey("Tab");
          await expect.element(button).toHaveFocus();
          await pressKey(key);
          await expect
            .element(page.getByRole("row"))
            .toHaveLength(orientation === "addOrRemoveRows" ? 3 : 2);
          await expect.element(page.getByRole("cell")).toHaveLength(6);
        },
      );
    });
  });
});
