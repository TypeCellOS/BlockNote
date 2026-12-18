import { assert, expect } from "vite-plus/test";
import type {} from "../../../../../tests/vitestSetup.node-fixtures.js";
import { blockTable } from "../block-table.js";
import { BlockNoteSchema } from "../BlockNoteSchema.js";
import { resolveGrid } from "./grid.js";
import { deleteRowsOrColumns, insertColumn, insertRow } from "./structure.js";
import { TableBehaviorExtension } from "./TableBehaviorExtension.js";

const schema = BlockNoteSchema.create().extend({ blockSpecs: { blockTable } });

it.for([false, true])(
  "gives split and inserted cells addressable paragraph IDs (mixed schema: %s)",
  async (mixed, { setupEditor }) => {
    const blockOnlySchema = BlockNoteSchema.create()
      .except({ blockSpecs: ["table"] })
      .extend({ blockSpecs: { blockTable } });
    const initialContent = [
      {
        id: "table",
        type: "blockTable",
        content: {
          type: "blockTableContent",
          columnWidths: [120, 180],
          rows: [
            {
              cells: [
                {
                  type: "blockTableCell",
                  props: { rowspan: 2, colspan: 2 },
                  content: [{ id: "source", content: "Keep me" }],
                },
              ],
            },
            { cells: [] },
          ],
        },
      },
    ] satisfies (typeof blockOnlySchema.PartialBlock)[];
    const { editor } = mixed
      ? await setupEditor({ schema, initialContent })
      : await setupEditor({ schema: blockOnlySchema, initialContent });
    const behavior = editor.getExtension(TableBehaviorExtension);
    assert(behavior);
    const source = editor.getBlock("source");
    assert(source);
    const sourceId = source.id;

    function expectAddressableCells(count: number) {
      const table = editor.getBlock("table");
      assert(table?.type === "blockTable");
      const cells = table.content.rows.flatMap(({ cells }) => cells);
      expect(cells).toHaveLength(count);
      const blocks = cells.map(({ content }) => {
        expect(content).toHaveLength(1);
        const [block] = content;
        if (block.id === sourceId) {
          expect(block).toEqual(source);
        } else {
          expect(block).toMatchObject({ type: "paragraph", content: [] });
        }
        expect(editor.getBlock(block.id)).toEqual(block);
        return block.id;
      });
      expect(new Set(blocks).size).toBe(count);
      return blocks;
    }

    const ids = editor.transact(() => {
      expect(
        behavior.splitCell({ id: "table", targetCell: { row: 0, col: 0 } }),
      ).toBe(true);
      const splitIds = expectAddressableCells(4);
      expect(splitIds[0]).toBe(sourceId);
      const table = editor.getBlock("table");
      assert(table?.type === "blockTable");
      expect(table.content.columnWidths).toEqual([120, 180]);

      expect(
        behavior.insertRow({ id: "table", rowIndex: 0, side: "after" }),
      ).toBe(true);
      behavior.insertColumn({ id: "table", columnIndex: 0, side: "after" });
      expect(behavior.resizeTableEdge("table", "row", 2)).toBe(true);
      expect(behavior.resizeTableEdge("table", "column", 2)).toBe(true);

      const grownIds = expectAddressableCells(25);
      expect(grownIds).toEqual(expect.arrayContaining(splitIds));
      return grownIds;
    });

    expect(expectAddressableCells(25)).toEqual(ids);
  },
);

it("preserves adjacent rowspans after a colspan when inserting and deleting rows", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    schema,
    initialContent: [
      {
        id: "span-table",
        type: "blockTable",
        content: {
          type: "blockTableContent",
          rows: [
            {
              cells: [
                {
                  type: "blockTableCell",
                  props: { colspan: 2, rowspan: 2 },
                  content: [{ id: "spanning", content: "Spans both rows" }],
                },
                {
                  type: "blockTableCell",
                  props: { rowspan: 2 },
                  content: [{ id: "adjacent", content: "Adjacent rowspan" }],
                },
                { type: "blockTableCell", content: [{ content: "Deleted" }] },
              ],
            },
            {
              cells: [
                {
                  type: "blockTableCell",
                  content: [{ id: "retained", content: "Retained" }],
                },
              ],
            },
          ],
        },
      },
    ],
  });
  const table = editor.getBlock("span-table");
  assert(table?.type === "blockTable");
  const [spanning, adjacent] = table.content.rows[0].cells;
  const retained = table.content.rows[1].cells[0];
  editor.setTextCursorPosition("adjacent", "end");

  editor.transact((tr) => {
    const grid = resolveGrid(tr.doc, "span-table");
    assert(grid);
    insertRow(tr, grid, 1);
    const expanded = editor.getBlock("span-table");
    assert(expanded?.type === "blockTable");
    expect(expanded.content.rows[0].cells.slice(0, 2)).toEqual([
      { ...spanning, props: { ...spanning.props, rowspan: 3 } },
      { ...adjacent, props: { ...adjacent.props, rowspan: 3 } },
    ]);
    expect(expanded.content.rows[1].cells).toHaveLength(1);
    const expandedGrid = resolveGrid(tr.doc, "span-table");
    assert(expandedGrid);
    deleteRowsOrColumns(tr, expandedGrid, "row", 0, 2);
  });

  const updated = editor.getBlock("span-table");
  assert(updated?.type === "blockTable");
  expect(updated.content.rows).toEqual([
    {
      cells: [
        { ...spanning, props: { ...spanning.props, rowspan: 1 } },
        { ...adjacent, props: { ...adjacent.props, rowspan: 1 } },
        retained,
      ],
    },
  ]);
  expect(editor.getTextCursorPosition().block.id).toBe("adjacent");
  editor.transact(({ selection }) => {
    expect(selection.empty).toBe(true);
    expect(selection.$head.parentOffset).toBe("Adjacent rowspan".length);
  });
});

it("keeps the original caret row when deleting a merged column span", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    schema,
    initialContent: [
      {
        id: "span-table",
        type: "blockTable",
        content: {
          type: "blockTableContent",
          rows: [
            {
              cells: [
                { type: "blockTableCell", content: [{ content: "Top" }] },
                {
                  type: "blockTableCell",
                  props: { colspan: 2 },
                  content: [{ content: "Wide" }],
                },
              ],
            },
            {
              cells: [
                { type: "blockTableCell", content: [{ content: "Middle" }] },
                {
                  type: "blockTableCell",
                  props: { rowspan: 2 },
                  content: [{ content: "Tall" }],
                },
                { type: "blockTableCell", content: [{ content: "Right" }] },
              ],
            },
            {
              cells: [
                {
                  type: "blockTableCell",
                  content: [{ id: "bottom", content: "Bottom" }],
                },
                {
                  type: "blockTableCell",
                  content: [{ id: "caret", content: "Caret here" }],
                },
              ],
            },
          ],
        },
      },
    ],
  });
  editor.setTextCursorPosition("caret", "end");

  editor.transact((tr) => {
    const grid = resolveGrid(tr.doc, "span-table");
    assert(grid);
    deleteRowsOrColumns(tr, grid, "column", 1, 3);
  });

  expect(editor.getBlock("caret")).toBeUndefined();
  expect(editor.getTextCursorPosition().block.id).toBe("bottom");
});

it("composes successive column insertions at logical indices through a colspan", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    schema,
    initialContent: [
      {
        id: "spanned",
        type: "blockTable",
        content: {
          type: "blockTableContent",
          columnWidths: [120, 180, 240],
          rows: [
            {
              cells: [
                {
                  type: "blockTableCell",
                  props: { colspan: 2 },
                  content: [{ id: "span", content: "Spanning" }],
                },
                { type: "blockTableCell", content: [{ content: "Third" }] },
              ],
            },
            {
              cells: Array.from({ length: 3 }, () => ({
                type: "blockTableCell",
              })),
            },
          ],
        },
      },
    ],
  });
  const before = editor.getBlock("spanned");
  assert(before?.type === "blockTable");
  const [[span, third], [firstBelow, secondBelow, thirdBelow]] =
    before.content.rows.map(({ cells }) => cells);
  editor.setTextCursorPosition("span", "end");

  editor.transact((tr) => {
    const grid = resolveGrid(tr.doc, "spanned");
    assert(grid);
    insertColumn(tr, grid, 1);
    const expandedGrid = resolveGrid(tr.doc, "spanned");
    assert(expandedGrid);
    insertColumn(tr, expandedGrid, 4);
  });

  const after = editor.getBlock("spanned");
  assert(after?.type === "blockTable");
  expect(after.content.columnWidths).toEqual([120, 0, 180, 240, undefined]);
  const [top, bottom] = after.content.rows.map(({ cells }) => cells);
  expect(top).toHaveLength(3);
  expect(top[0]).toEqual({ ...span, props: { ...span.props, colspan: 3 } });
  expect(top[1]).toEqual(third);
  expect(bottom).toHaveLength(5);
  expect([bottom[0], bottom[2], bottom[3]]).toEqual([
    firstBelow,
    secondBelow,
    thirdBelow,
  ]);
  expect(editor.getTextCursorPosition().block.id).toBe("span");
  editor.transact(({ selection }) => {
    expect(selection.empty).toBe(true);
    expect(selection.$head.parentOffset).toBe("Spanning".length);
  });
});
