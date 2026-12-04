import { BlockNoteSchema } from "@blocknote/core";
import { assert, expect } from "vite-plus/test";
import type { CommandContext } from "../../../../../tests/src/commands/index.js";
import { blockTable } from "../../../../core/src/blocks/block-table.js";
import { defaultBlockSpecs } from "../../../../core/src/blocks/defaultBlocks.js";

const schema = BlockNoteSchema.create({
  blockSpecs: { ...defaultBlockSpecs, blockTable },
});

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
  ["table", "row"],
  ["table", "column"],
  ["blockTable", "row"],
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
    expect(editor.getBlock(id)?.content).not.toMatchObject({ [headerKey]: 1 });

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
