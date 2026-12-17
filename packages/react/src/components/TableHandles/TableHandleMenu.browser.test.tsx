import { BlockNoteSchema } from "@blocknote/core";
import { TableBehaviorExtension } from "@blocknote/core/extensions";
import { assert, expect } from "vite-plus/test";
import type { CommandContext } from "../../../../../tests/src/commands/index.js";
import { blockTable } from "../../../../core/src/blocks/block-table.js";
import { defaultBlockSpecs } from "../../../../core/src/blocks/defaultBlocks.js";

const schema = BlockNoteSchema.create({
  blockSpecs: { ...defaultBlockSpecs, blockTable },
});

it.for(["Colors", "Header row"] as const)(
  "does not redirect the %s action to a newly inserted row",
  async (action, { setupEditor, page, positionalMouse }) => {
    const { editor, rootNode } = await setupEditor({
      schema,
      tables: { headers: true, cellBackgroundColor: true },
      initialContent: [
        {
          id: "rich",
          type: "blockTable",
          content: {
            type: "blockTableContent",
            rows: ["A", "B"].map((text) => ({
              cells: [{ type: "blockTableCell", content: [{ content: text }] }],
            })),
          },
        },
      ],
    });
    const table = rootNode.querySelector("table")!;
    const item = page.getByText(action, { exact: true });
    const rowIndex = action === "Colors" ? 1 : 0;
    await openHandleMenu(
      rootNode,
      table.rows[rowIndex].cells[0],
      "row",
      positionalMouse,
    );
    await expect.element(item).toBeVisible();
    if (action === "Colors") {
      await item.hover();
      await expect
        .element(page.getByText("Red", { exact: true }))
        .toBeVisible();
    }

    const behavior = editor.getExtension(TableBehaviorExtension)!;
    expect(behavior.insertRow({ id: "rich", rowIndex, side: "before" })).toBe(
      true,
    );
    expect([...table.rows].map((row) => row.textContent)).toEqual(
      rowIndex === 1 ? ["A", "", "B"] : ["", "A", "B"],
    );
    if (action === "Colors") {
      await page.getByText("Colors", { exact: true }).hover();
      await page.getByText("Red", { exact: true }).click();
      const colored = table.querySelectorAll('[data-background-color="red"]');
      expect(Array.from(colored, (cell) => cell.textContent)).toEqual(["B"]);
    } else {
      // The moved cell is no longer in the first row and can't toggle headers.
      await expect.element(item).not.toBeInTheDocument();
      expect(table.querySelector("th")).toBeNull();
    }
  },
);

async function openHandleMenu(
  rootNode: ParentNode,
  cell: Element,
  axis: "row" | "column",
  positionalMouse: CommandContext["positionalMouse"],
) {
  const cellRect = cell.getBoundingClientRect();
  await positionalMouse({
    type: "move",
    x: cellRect.left + cellRect.width / 2,
    y: cellRect.top + cellRect.height / 2,
  });
  const selector =
    axis === "column"
      ? '.bn-table-handle[style*="rotate"]'
      : '.bn-table-handle:not([style*="rotate"])';
  await expect.poll(() => rootNode.querySelector(selector)).not.toBeNull();
  const handle = rootNode.querySelector(selector)!.getBoundingClientRect();
  await positionalMouse({
    type: "click",
    x: handle.left + handle.width / 2,
    y: handle.top + handle.height / 2,
  });
}

it.for([
  ["ltr", "left", ["A", "", "B", "C"]],
  ["ltr", "right", ["A", "B", "", "C"]],
  ["rtl", "left", ["A", "B", "", "C"]],
  ["rtl", "right", ["A", "", "B", "C"]],
] as const)(
  "uses the %s table's direction when inserting to the %s",
  async ([dir, side, expected], { setupEditor, page, positionalMouse }) => {
    const { editor, rootNode } = await setupEditor({
      initialContent: [
        {
          type: "table",
          content: {
            type: "tableContent",
            columnWidths: [100, 100, 100],
            rows: [{ cells: ["A", "B", "C"] }],
          },
        },
      ],
    });
    const table = rootNode.querySelector("table")!;
    table.dir = dir;
    await openHandleMenu(
      rootNode,
      table.rows[0].cells[1],
      "column",
      positionalMouse,
    );
    await page
      .getByText(editor.dictionary.table_handle[`add_${side}_menuitem`], {
        exact: true,
      })
      .click();
    expect([...table.rows[0].cells].map((cell) => cell.textContent)).toEqual(
      expected,
    );
  },
);

it("deletes the targeted column when table reordering is disabled", async ({
  setupEditor,
  page,
  positionalMouse,
}) => {
  const { editor, rootNode } = await setupEditor({
    disableExtensions: ["tableReorder"],
    initialContent: [
      {
        type: "table",
        content: { type: "tableContent", rows: [{ cells: ["A", "B", "C"] }] },
      },
    ],
  });
  const table = rootNode.querySelector("table")!;
  await openHandleMenu(
    rootNode,
    table.rows[0].cells[1],
    "column",
    positionalMouse,
  );
  await page
    .getByText(editor.dictionary.table_handle.delete_column_menuitem, {
      exact: true,
    })
    .click();
  expect([...table.rows[0].cells].map((cell) => cell.textContent)).toEqual([
    "A",
    "C",
  ]);
});

it.for([
  ["table", "row"],
  ["blockTable", "column"],
] as const)(
  "uses the stock %s %s menu to toggle headings and color cells",
  async ([type, axis], { setupEditor, page, positionalMouse }) => {
    const { editor, rootNode } = await setupEditor({
      schema,
      tables: {
        headers: true,
        cellBackgroundColor: true,
        cellTextColor: false,
      },
      initialContent: [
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
      ],
    });
    const id = type === "table" ? "simple" : "rich";
    const otherId = id === "simple" ? "rich" : "simple";
    const otherTable = editor.getBlock(otherId);
    function target() {
      const cell = rootNode.querySelector(
        `[data-id="${id}"] tbody tr > :first-child`,
      );
      assert(cell);
      return cell;
    }
    const headerName = axis === "row" ? "Header row" : "Header column";
    const headerKey = axis === "row" ? "headerRows" : "headerCols";
    const header = page.getByText(headerName, { exact: true });

    await openHandleMenu(rootNode, target(), axis, positionalMouse);
    await header.click();
    expect(editor.getBlock(id)?.content).toMatchObject({ [headerKey]: 1 });

    await openHandleMenu(rootNode, target(), axis, positionalMouse);
    await header.click();
    expect(editor.getBlock(id)?.content).not.toHaveProperty(
      headerKey,
      expect.any(Number),
    );

    await openHandleMenu(rootNode, target(), axis, positionalMouse);
    await page.getByText("Colors", { exact: true }).hover();
    await page.getByText("Red", { exact: true }).click();
    const colored = rootNode.querySelectorAll(
      `[data-id="${id}"] tbody [data-background-color="red"]`,
    );
    expect(Array.from(colored, (cell) => cell.textContent)).toEqual(
      axis === "row" ? ["A", "B"] : ["A", "C"],
    );
    expect(editor.getBlock(otherId)).toEqual(otherTable);
    expect(editor.getBlock("cell-0-0")).toMatchObject({
      content: [{ type: "text", text: "A" }],
    });
  },
);

it("starts a row reorder from the rendered handle and hides menu actions during drag", async ({
  setupEditor,
  positionalMouse,
  page,
}) => {
  const { rootNode } = await setupEditor({
    initialContent: [
      {
        type: "table",
        content: {
          type: "tableContent",
          rows: [{ cells: ["A"] }, { cells: ["B"] }],
        },
      },
    ],
  });
  const cell = rootNode.querySelector("td")!.getBoundingClientRect();
  const point = {
    clientX: cell.x + cell.width / 2,
    clientY: cell.y + cell.height / 2,
  };
  await positionalMouse({ type: "move", x: point.clientX, y: point.clientY });
  const handle = () =>
    rootNode.querySelector<HTMLElement>(
      '.bn-table-handle:not([style*="rotate"])',
    );
  await expect.poll(handle).not.toBeNull();
  const row = handle()!;
  const event = new DragEvent("dragstart", {
    ...point,
    bubbles: true,
    cancelable: true,
    dataTransfer: new DataTransfer(),
  });
  try {
    expect(row.dispatchEvent(event)).toBe(true);
    await expect
      .poll(() => rootNode.querySelector(".bn-table-drag-source")?.textContent)
      .toBe("A");
    row.click();
    await expect
      .element(page.getByText("Add row above", { exact: true }))
      .not.toBeInTheDocument();
  } finally {
    row.dispatchEvent(new DragEvent("dragend", { bubbles: true }));
  }
  await expect
    .poll(() => rootNode.querySelector(".bn-table-drag-source"))
    .toBeNull();
});
