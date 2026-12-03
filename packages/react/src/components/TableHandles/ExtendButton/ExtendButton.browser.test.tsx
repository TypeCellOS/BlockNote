import {
  EMPTY_CELL_HEIGHT,
  EMPTY_CELL_WIDTH,
  type PartialBlock,
  mapTableCell,
} from "@blocknote/core";
import { TableHandlesExtension } from "@blocknote/core/extensions";
import { assert, describe, expect, vi } from "vite-plus/test";
import type { BrowserContext } from "../../../../../../tests/src/fixtures/editor.js";
import { ExtendButton } from "./ExtendButton.js";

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
      rows: [{ cells: ["A", "B"] }, { cells: ["C", "D"] }],
    },
  },
  { id: "after", type: "paragraph", content: "Keep" },
];
async function mount(
  setupEditor: BrowserContext["setupEditor"],
  page: BrowserContext["page"],
  orientation: "addOrRemoveRows" | "addOrRemoveColumns",
  dir: "ltr" | "rtl" = "ltr",
) {
  const hideOtherElements = vi.fn();
  const result = await setupEditor({
    initialContent,
    props: { ...viewProps, dir },
    children: (
      <ExtendButton
        orientation={orientation}
        hideOtherElements={hideOtherElements}
      />
    ),
  });
  await page.getByRole("cell", { name: "D", exact: true }).hover();
  const button = page.getByRole("button");
  await expect.element(button).toBeVisible();
  return { ...result, button, hideOtherElements };
}

describe("ExtendButton", () => {
  describe("unit", () => {
    // TODO: ExtendButton does not subscribe to editability changes.
    it.skip("hides in read-only mode and responds to editability changes", async ({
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
      await expect.element(button).toBeVisible();
    });
    // TODO: editingState starts undefined, but the CSS class checks against null.
    it.skip.for(["addOrRemoveRows", "addOrRemoveColumns"] as const)(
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
        const { editor, button, hideOtherElements } = await mount(
          setupEditor,
          page,
          orientation,
        );
        const before = editor.getBlock("table");
        assert(before?.type === "table");
        const other = editor.getBlock("after");
        await button.click();
        const after = editor.getBlock("table");
        assert(after?.type === "table");
        expect(after.content.rows).toEqual(
          orientation === "addOrRemoveRows"
            ? [
                ...before.content.rows,
                { cells: [mapTableCell([]), mapTableCell([])] },
              ]
            : before.content.rows.map((row) => ({
                ...row,
                cells: [...row.cells, mapTableCell([])],
              })),
        );
        expect(editor.getBlock("after")).toEqual(other);
        expect(hideOtherElements).toHaveBeenLastCalledWith(false);
      },
    );

    it.for([
      { orientation: "addOrRemoveRows", dir: "ltr" },
      { orientation: "addOrRemoveColumns", dir: "ltr" },
      { orientation: "addOrRemoveColumns", dir: "rtl" },
    ] as const)(
      "drags to grow and shrink without removing populated cells: $orientation $dir",
      async ({ orientation, dir }, { setupEditor, page, positionalMouse }) => {
        const { editor, button, hideOtherElements } = await mount(
          setupEditor,
          page,
          orientation,
          dir,
        );
        const before = editor.getBlock("table");
        assert(before?.type === "table");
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
        await positionalMouse({ type: "move", x, y }, { type: "down" });
        expect(hideOtherElements).toHaveBeenLastCalledWith(true);
        await positionalMouse({
          type: "move",
          x: x + dx * 2,
          y: y + dy * 2,
          steps: 10,
        });
        const expanded = editor.getBlock("table");
        assert(expanded?.type === "table");
        expect(expanded.content.rows).toEqual(
          orientation === "addOrRemoveRows"
            ? [
                ...before.content.rows,
                { cells: [mapTableCell([]), mapTableCell([])] },
                { cells: [mapTableCell([]), mapTableCell([])] },
              ]
            : before.content.rows.map((row) => ({
                ...row,
                cells: [...row.cells, mapTableCell([]), mapTableCell([])],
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
        expect(hideOtherElements).toHaveBeenLastCalledWith(false);
        // Released mouse movements must no longer resize the table or freeze hover.
        await page.getByRole("cell", { name: "A", exact: true }).hover();
        await expect
          .poll(() => extension.store.state)
          .toMatchObject({ rowIndex: 0, colIndex: 0 });
        expect(editor.getBlock("table")).toEqual(before);
        expect(editor.getBlock("after")).toEqual(other);
        await button.click();
        const afterClick = editor.getBlock("table");
        assert(afterClick?.type === "table");
        expect(
          orientation === "addOrRemoveRows"
            ? afterClick.content.rows.length
            : afterClick.content.rows[0].cells.length,
        ).toBe(3);
      },
    );
  });
  describe("aria", () => {
    // TODO: ExtendButton does not provide an accessible label.
    it.skip.for(["addOrRemoveRows", "addOrRemoveColumns"] as const)(
      "names the %s control",
      async (orientation, { setupEditor, page }) => {
        const { button } = await mount(setupEditor, page, orientation);
        await expect.element(button).toHaveAccessibleName(/\S/);
      },
    );
  });
  describe("axe", () => {
    // TODO: Both buttons fail button-name; the column button also fails target-size.
    it.skip.for(["addOrRemoveRows", "addOrRemoveColumns"] as const)(
      "checks %s",
      async (orientation, { setupEditor, page, runAxe }) => {
        const { button } = await mount(setupEditor, page, orientation);
        expect((await runAxe(button)).violations).toEqual([]);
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
        const { editor, button } = await mount(setupEditor, page, orientation);
        // Tab within a table navigates cells; start outside the table.
        editor.setTextCursorPosition("before", "end");
        editor.focus();
        const compare = captureFocusOutline(button);
        await pressKey("Tab");
        await expect.element(button).toHaveFocus();
        await compare();
      },
    );
    it.for(["Enter", "Space"])(
      "activates with %s",
      async (key, { setupEditor, page, pressKey }) => {
        const { editor, button } = await mount(
          setupEditor,
          page,
          "addOrRemoveRows",
        );
        // Tab within a table navigates cells; start outside the table.
        editor.setTextCursorPosition("before", "end");
        editor.focus();
        await pressKey("Tab");
        await expect.element(button).toHaveFocus();
        await pressKey(key);
        await expect.element(page.getByRole("row")).toHaveLength(3);
      },
    );
  });
});
