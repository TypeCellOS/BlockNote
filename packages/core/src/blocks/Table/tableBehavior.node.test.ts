import { assert, expect } from "vite-plus/test";
import type {} from "../../../../../tests/vitestSetup.node-fixtures.js";
import { blockTable, TableBlockSchema } from "../block-table.js";
import { defaultBlockSpecs } from "../defaultBlocks.js";
import { TableBehaviorExtension } from "./TableBehaviorExtension.js";

const schema = TableBlockSchema.create({
  blockSpecs: { ...defaultBlockSpecs, blockTable },
});

it("resizes both table families without replacing surviving cells", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    schema,
    tables: { headers: true },
    initialContent: [
      {
        id: "simple",
        type: "table",
        content: {
          type: "tableContent",
          headerRows: 1,
          columnWidths: [125],
          rows: [{ cells: ["Heading"] }, { cells: ["Body"] }],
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
                {
                  type: "blockTableCell",
                  content: [
                    { id: "paragraph", content: "Paragraph" },
                    { id: "list", type: "bulletListItem", content: "List" },
                  ],
                },
              ],
            },
          ],
        },
      },
    ],
  });
  const behavior = editor.getExtension(TableBehaviorExtension);
  assert(behavior);
  editor.setTextCursorPosition("list", "end");
  const before = editor.document;

  expect(behavior.resizeTableEdge("rich", "row", 2)).toBe(true);
  expect(behavior.resizeTableEdge("rich", "column", 1)).toBe(true);
  const grown = editor.getBlock("rich");
  assert(grown?.type === "blockTable");
  expect(grown.content.rows.map(({ cells }) => cells.length)).toEqual([
    2, 2, 2,
  ]);
  expect(grown.content.rows[2].cells[1].content).toMatchObject([
    { type: "paragraph", content: [], children: [] },
  ]);
  expect(behavior.resizeTableEdge("rich", "column", -1)).toBe(true);
  expect(behavior.resizeTableEdge("rich", "row", -2)).toBe(true);
  expect(editor.getTextCursorPosition().block.id).toBe("list");
  expect(editor.document).toEqual(before);

  expect(behavior.resizeTableEdge("simple", "column", 1)).toBe(true);
  const simple = editor.getBlock("simple");
  assert(simple?.type === "table");
  expect(simple.content.headerRows).toBe(1);
  expect(simple.content.columnWidths).toEqual([125, undefined]);
  expect(behavior.resizeTableEdge("simple", "column", -1)).toBe(true);
  expect(behavior.resizeTableEdge("simple", "row", -1)).toBe(false);
  expect(editor.document).toEqual(before);
});

it("shrinks atomically against live content and only removes default empty paragraphs", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    schema,
    initialContent: [
      {
        id: "rich",
        type: "blockTable",
        content: {
          type: "blockTableContent",
          rows: [
            { cells: [{ type: "blockTableCell" }] },
            {
              cells: [
                { type: "blockTableCell", content: [{ id: "editable-edge" }] },
              ],
            },
          ],
        },
      },
    ],
  });
  const behavior = editor.getExtension(TableBehaviorExtension);
  assert(behavior);
  expect(behavior.resizeTableEdge("rich", "row", 1)).toBe(true);
  editor.updateBlock("editable-edge", { content: "An intervening edit" });
  const edited = editor.document;

  expect(behavior.resizeTableEdge("rich", "row", -2)).toBe(false);
  expect(editor.document).toEqual(edited);
  expect(behavior.resizeTableEdge("rich", "row", -1)).toBe(true);
  expect(editor.getBlock("editable-edge")).toMatchObject({
    content: [{ text: "An intervening edit" }],
  });
  editor.updateBlock("editable-edge", { type: "bulletListItem", content: [] });
  expect(behavior.resizeTableEdge("rich", "row", -1)).toBe(false);
  editor.updateBlock("editable-edge", { type: "paragraph" });
  expect(behavior.resizeTableEdge("rich", "row", -1)).toBe(true);
  expect(behavior.resizeTableEdge("rich", "row", -1)).toBe(false);
  editor.isEditable = false;
  expect(behavior.resizeTableEdge("rich", "row", 1)).toBe(false);
});

it("appends past a span but cannot shrink through it", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    initialContent: [
      {
        id: "simple",
        type: "table",
        content: {
          type: "tableContent",
          rows: [
            {
              cells: [{ type: "tableCell", props: { colspan: 2, rowspan: 2 } }],
            },
            { cells: [] },
          ],
        },
      },
    ],
  });
  const behavior = editor.getExtension(TableBehaviorExtension);
  assert(behavior);
  const before = editor.document;

  for (const axis of ["column", "row"] as const) {
    expect(behavior.resizeTableEdge("simple", axis, 1)).toBe(true);
    expect(behavior.resizeTableEdge("simple", axis, -2)).toBe(false);
    expect(behavior.resizeTableEdge("simple", axis, -1)).toBe(true);
    expect(editor.document).toEqual(before);
  }
});

it.for([
  { content: "text", shrinks: false },
  { content: "a hard break", shrinks: false },
  { content: "nothing", shrinks: true },
])(
  "checks a later simple-cell paragraph containing $content before shrinking",
  async ({ content, shrinks }, { setupEditor }) => {
    const { editor } = await setupEditor({
      initialContent: [
        {
          id: "simple",
          type: "table",
          content: {
            type: "tableContent",
            rows: [{ cells: ["Keep"] }, { cells: [""] }],
          },
        },
      ],
    });
    const behavior = editor.getExtension(TableBehaviorExtension);
    assert(behavior);

    editor.transact((tr) => {
      // The block API flattens simple cells to one paragraph. Seed the
      // multi-paragraph shape that ProseMirror table commands can leave behind.
      const schema = tr.doc.type.schema;
      const inlineContent =
        content === "text"
          ? schema.text("Later paragraph")
          : content === "a hard break"
            ? schema.nodes.hardBreak.create()
            : undefined;
      tr.doc.descendants((node, pos) => {
        if (node.type === schema.nodes.tableCell && !node.textContent) {
          const paragraph = schema.nodes.tableParagraph.createChecked(
            undefined,
            inlineContent,
          );
          tr.insert(pos + node.nodeSize - 1, paragraph);
          return false;
        }
        return true;
      });
    });
    const before = editor.document;

    expect(behavior.resizeTableEdge("simple", "row", -1)).toBe(shrinks);
    const table = editor.getBlock("simple");
    assert(table?.type === "table");
    expect(table.content.rows).toHaveLength(shrinks ? 1 : 2);
    if (!shrinks) {
      expect(editor.document).toEqual(before);
    }
  },
);

const initialContent: (typeof schema.PartialBlock)[] = [
  {
    id: "simple",
    type: "table",
    content: {
      type: "tableContent",
      rows: [{ cells: ["First"] }, { cells: ["Second"] }],
    },
  },
  {
    id: "blocks",
    type: "blockTable",
    content: {
      type: "blockTableContent",
      rows: [
        {
          cells: [
            {
              type: "blockTableCell",
              content: [{ id: "first-cell", content: "First" }],
            },
          ],
        },
        {
          cells: [
            {
              type: "blockTableCell",
              content: [{ id: "second-cell", content: "Second" }],
            },
          ],
        },
      ],
    },
  },
  { id: "caret", type: "paragraph", content: "Keep this caret" },
];

it.for([
  ["table", "simple", "blocks"],
  ["blockTable", "blocks", "simple"],
] as const)(
  "inserts an empty row in the explicit %s without moving the unrelated caret",
  async ([type, id, otherId], { setupEditor }) => {
    const { editor } = await setupEditor({ schema, initialContent });
    const tableBehavior = editor.getExtension(TableBehaviorExtension);
    assert(tableBehavior);
    const target = editor.getBlock(id);
    assert(target?.type === type);
    const otherTable = editor.getBlock(otherId);
    editor.setTextCursorPosition("caret", "end");
    editor.isEditable = false;
    const before = editor.prosemirrorState;

    expect(tableBehavior.insertRow({ id, rowIndex: 0, side: "after" })).toBe(
      true,
    );

    const updated = editor.getBlock(id);
    assert(updated?.type === type);
    expect(updated.content.rows).toHaveLength(3);
    expect(updated.content.rows[0]).toEqual(target.content.rows[0]);
    expect(updated.content.rows[2]).toEqual(target.content.rows[1]);
    const emptyCell =
      type === "table"
        ? { type: "tableCell", content: [] }
        : {
            type: "blockTableCell",
            content: [
              {
                type: "paragraph",
                content: [],
              },
            ],
          };
    expect(updated.content.rows[1]).toMatchObject({ cells: [emptyCell] });
    expect(editor.getBlock(otherId)).toEqual(otherTable);
    expect(editor.getTextCursorPosition().block.id).toBe("caret");
    editor.transact(({ selection }) => {
      expect(selection.empty).toBe(true);
      expect(selection.$head.parentOffset).toBe(
        before.selection.$head.parentOffset,
      );
    });
  },
);

it("leaves the transaction unchanged for non-actionable insertions", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({ schema, initialContent });
  const tableBehavior = editor.getExtension(TableBehaviorExtension);
  assert(tableBehavior);
  editor.removeBlocks(["simple"]);

  editor.transact((tr) => {
    for (const [id, rowIndex] of [
      ["missing", 0],
      ["simple", 0],
      ["caret", 0],
      ["blocks", 2],
    ] as const) {
      expect(tableBehavior.insertRow({ id, rowIndex, side: "after" })).toBe(
        false,
      );
    }
    expect(tr.docChanged).toBe(false);
    expect(tr.selectionSet).toBe(false);
  });
});

it("inserts a row in a block table added earlier in the same transaction", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({ schema, initialContent });
  const extension = editor.getExtension(TableBehaviorExtension);
  assert(extension);

  editor.transact(() => {
    editor.insertBlocks(
      [
        {
          id: "new-table",
          type: "blockTable",
          content: {
            type: "blockTableContent",
            rows: [{ cells: [{ type: "blockTableCell" }] }],
          },
        },
      ],
      "simple",
      "before",
    );
    extension.insertRow({ id: "new-table", rowIndex: 0, side: "after" });
  });

  const table = editor.getBlock("new-table");
  assert(table?.type === "blockTable");
  expect(table.content.rows).toHaveLength(2);
});

it("fills the first inserted row with empty paragraphs in a block-only schema", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    schema: TableBlockSchema.create(),
    initialContent: [
      {
        id: "blocks",
        type: "blockTable",
        content: {
          type: "blockTableContent",
          rows: [
            { cells: [{ type: "blockTableCell", props: { colspan: 2 } }] },
          ],
        },
      },
    ],
  });
  const tableBehavior = editor.getExtension(TableBehaviorExtension);
  assert(tableBehavior);

  tableBehavior.insertRow({
    id: "blocks",
    rowIndex: 0,
    side: "before",
  });

  const table = editor.getBlock("blocks");
  assert(table?.type === "blockTable");
  const { cells } = table.content.rows[0];
  expect(cells).toHaveLength(2);
  for (const cell of cells) {
    expect(cell.content).toMatchObject([{ type: "paragraph", content: [] }]);
  }
});

it.for([
  ["table", "simple", "blocks"],
  ["blockTable", "blocks", "simple"],
] as const)(
  "deletes rows from the explicit %s and removes the table when none remain",
  async ([type, id, otherId], { setupEditor }) => {
    const { editor } = await setupEditor({ schema, initialContent });
    const tableBehavior = editor.getExtension(TableBehaviorExtension);
    assert(tableBehavior);
    const target = editor.getBlock(id);
    assert(target?.type === type);
    const otherTable = editor.getBlock(otherId);
    editor.setTextCursorPosition("caret", "end");
    editor.isEditable = false;

    editor.transact((tr) => {
      const { $head } = tr.selection;
      expect(tableBehavior.deleteRow({ id, rowIndex: 0 })).toBe(true);

      const updated = editor.getBlock(id);
      assert(updated?.type === type);
      expect(updated.content.rows).toEqual([target.content.rows[1]]);

      expect(tableBehavior.deleteRow({ id, rowIndex: 0 })).toBe(true);
      expect(tr.selection.empty).toBe(true);
      expect(tr.selection.$head.parentOffset).toBe($head.parentOffset);
    });

    expect(editor.getBlock(id)).toBeUndefined();
    expect(editor.getBlock(otherId)).toEqual(otherTable);
    expect(editor.getTextCursorPosition().block.id).toBe("caret");
  },
);

it("leaves the transaction unchanged when the table or logical row cannot be resolved", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({ schema, initialContent });
  const tableBehavior = editor.getExtension(TableBehaviorExtension);
  assert(tableBehavior);

  editor.transact((tr) => {
    for (const [id, rowIndex] of [
      ["missing", 0],
      ["caret", 0],
      ["simple", -1],
      ["simple", 0.5],
      ["simple", 2],
    ] as const) {
      expect(tableBehavior.deleteRow({ id, rowIndex })).toBe(false);
    }
    expect(tr.docChanged).toBe(false);
    expect(tr.selectionSet).toBe(false);
  });
});

it.for([
  [0, "first-cell", "second-cell"],
  [1, "second-cell", "first-cell"],
] as const)(
  "moves a caret in deleted row %i to the start of the surviving adjacent row",
  async ([rowIndex, deleted, surviving], { setupEditor }) => {
    const { editor } = await setupEditor({ schema, initialContent });
    const tableBehavior = editor.getExtension(TableBehaviorExtension);
    assert(tableBehavior);
    editor.setTextCursorPosition(deleted, "end");

    tableBehavior.deleteRow({ id: "blocks", rowIndex });

    expect(editor.getBlock(deleted)).toBeUndefined();
    expect(editor.getTextCursorPosition().block.id).toBe(surviving);
    editor.transact(({ selection }) => {
      expect(selection.empty).toBe(true);
      expect(selection.$head.parentOffset).toBe(0);
    });
  },
);

it("moves a caret in the last row to the following block when the table is removed", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    schema,
    initialContent: [
      { type: "paragraph", content: "Before" },
      {
        id: "single-row",
        type: "blockTable",
        content: {
          type: "blockTableContent",
          rows: [
            {
              cells: [{ type: "blockTableCell", content: [{ id: "cell" }] }],
            },
          ],
        },
      },
      { id: "after", type: "paragraph", content: "After" },
    ],
  });
  const tableBehavior = editor.getExtension(TableBehaviorExtension);
  assert(tableBehavior);
  editor.setTextCursorPosition("cell");

  tableBehavior.deleteRow({ id: "single-row", rowIndex: 0 });

  expect(editor.getBlock("single-row")).toBeUndefined();
  expect(editor.getTextCursorPosition().block.id).toBe("after");
  editor.transact(({ selection }) => {
    expect(selection.empty).toBe(true);
    expect(selection.$head.parentOffset).toBe(0);
  });
});

it("uses the hovered physical cell for simple-table column handles", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    schema,
    initialContent: [
      {
        id: "simple",
        type: "table",
        content: {
          type: "tableContent",
          rows: [
            {
              cells: [
                {
                  type: "tableCell",
                  content: "Merged",
                  props: { colspan: 2 },
                },
                { type: "tableCell", content: "Right" },
              ],
            },
            { cells: ["First", "Second", "Third"] },
          ],
        },
      },
    ],
  });
  const behavior = editor.getExtension(TableBehaviorExtension);
  assert(behavior);
  const handle = {
    id: "simple",
    axis: "column",
    targetCell: { row: 1, col: 0 },
  } as const;
  const original = editor.getBlock("simple");
  assert(original?.type === "table");
  const [first, second, third] = original.content.rows[1].cells;

  behavior.insertAtHandle({ ...handle, side: "after" });

  const inserted = editor.getBlock("simple");
  assert(inserted?.type === "table");
  expect(inserted.content.rows[0].cells[0]).toMatchObject({
    props: { colspan: 3 },
  });
  expect(inserted.content.rows[1].cells).toEqual([
    first,
    expect.objectContaining({ type: "tableCell", content: [] }),
    second,
    third,
  ]);

  expect(behavior.deleteAtHandle(handle)).toBe(true);

  const deleted = editor.getBlock("simple");
  assert(deleted?.type === "table");
  expect(deleted.content.rows[0]).toEqual(original.content.rows[0]);
  expect(deleted.content.rows[1].cells).toEqual([
    expect.objectContaining({ type: "tableCell", content: [] }),
    second,
    third,
  ]);
});

it.for([
  ["table", "simple", "blocks"],
  ["blockTable", "blocks", "simple"],
] as const)(
  "inserts an empty column in the explicit %s without moving the unrelated caret",
  async ([type, id, otherId], { setupEditor }) => {
    const { editor } = await setupEditor({ schema, initialContent });
    const tableBehavior = editor.getExtension(TableBehaviorExtension);
    assert(tableBehavior);
    const target = editor.getBlock(id);
    assert(target?.type === type);
    const otherTable = editor.getBlock(otherId);
    editor.setTextCursorPosition("caret", "end");
    editor.isEditable = false;

    tableBehavior.insertColumn({ id, columnIndex: 0, side: "before" });

    const updated = editor.getBlock(id);
    assert(updated?.type === type);
    expect(updated.content.columnWidths).toEqual([undefined, undefined]);
    expect(updated.content.rows).toHaveLength(2);
    for (const [index, { cells }] of updated.content.rows.entries()) {
      expect(cells).toHaveLength(2);
      expect(cells[1]).toEqual(target.content.rows[index].cells[0]);
      const empty = cells[0];
      if (type === "blockTable") {
        expect(empty).toMatchObject({
          type: "blockTableCell",
          content: [{ type: "paragraph", content: [] }],
        });
      } else {
        expect(empty).toMatchObject({ type: "tableCell", content: [] });
      }
    }
    expect(editor.getBlock(otherId)).toEqual(otherTable);
    expect(editor.getTextCursorPosition().block.id).toBe("caret");
    editor.transact(({ selection }) => {
      expect(selection.empty).toBe(true);
      expect(selection.$head.parentOffset).toBe("Keep this caret".length);
    });
  },
);

it("leaves the transaction unchanged when inserting or deleting at invalid column targets", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({ schema, initialContent });
  const tableBehavior = editor.getExtension(TableBehaviorExtension);
  assert(tableBehavior);
  editor.removeBlocks(["simple"]);

  editor.transact((tr) => {
    for (const [id, columnIndex] of [
      ["missing", 0],
      ["simple", 0],
      ["caret", 0],
      ["blocks", -1],
      ["blocks", 0.5],
      ["blocks", 1],
    ] as const) {
      tableBehavior.insertColumn({ id, columnIndex, side: "after" });
      tableBehavior.deleteColumn({ id, columnIndex });
    }
    expect(tr.docChanged).toBe(false);
    expect(tr.selectionSet).toBe(false);
  });
});

it.for(["table", "blockTable"] as const)(
  "composes column deletions in the %s and removes it when no columns remain",
  async (type, { setupEditor }) => {
    const columnWidths = [120, 180, 240];
    const { editor } = await setupEditor({
      schema,
      initialContent: [
        type === "table"
          ? {
              id: "target",
              type,
              content: {
                type: "tableContent",
                columnWidths,
                rows: [{ cells: ["First", "Keep", "Last"] }],
              },
            }
          : {
              id: "target",
              type,
              content: {
                type: "blockTableContent",
                columnWidths,
                rows: [
                  {
                    cells: ["First", "Keep", "Last"].map((text) => ({
                      type: "blockTableCell",
                      content: [{ id: text, content: text }],
                    })),
                  },
                ],
              },
            },
        ...initialContent,
      ],
    });
    const tableBehavior = editor.getExtension(TableBehaviorExtension);
    assert(tableBehavior);
    const before = editor.getBlock("target");
    assert(before?.type === type);
    editor.setTextCursorPosition("caret", "end");

    editor.transact(() => {
      tableBehavior.deleteColumn({ id: "target", columnIndex: 0 });
      tableBehavior.deleteColumn({ id: "target", columnIndex: 1 });
    });

    const updated = editor.getBlock("target");
    assert(updated?.type === type);
    expect(updated.content.columnWidths).toEqual([180]);
    expect(updated.content.rows).toEqual([
      { cells: [before.content.rows[0].cells[1]] },
    ]);

    tableBehavior.deleteColumn({ id: "target", columnIndex: 0 });

    expect(editor.getBlock("target")).toBeUndefined();
    expect(editor.getTextCursorPosition().block.id).toBe("caret");
    editor.transact(({ selection }) => {
      expect(selection.empty).toBe(true);
      expect(selection.$head.parentOffset).toBe("Keep this caret".length);
    });
  },
);

it.for([
  { cells: ["left", "right"], columnIndex: 0, expected: "right" },
  { cells: ["left", "right"], columnIndex: 1, expected: "left" },
  { cells: ["left"], columnIndex: 0, expected: "after" },
])(
  "moves a caret in deleted content to $expected",
  async ({ cells, columnIndex, expected }, { setupEditor }) => {
    const { editor } = await setupEditor({
      schema,
      initialContent: [
        {
          id: "target",
          type: "blockTable",
          content: {
            type: "blockTableContent",
            rows: [
              {
                cells: cells.map((id) => ({
                  type: "blockTableCell",
                  content: [{ id, content: id }],
                })),
              },
            ],
          },
        },
        { id: "after", content: "After" },
      ],
    });
    const tableBehavior = editor.getExtension(TableBehaviorExtension);
    assert(tableBehavior);
    const deleted = cells[columnIndex];
    editor.setTextCursorPosition(deleted, "end");

    tableBehavior.deleteColumn({ id: "target", columnIndex });

    expect(editor.getBlock(deleted)).toBeUndefined();
    expect(editor.getTextCursorPosition().block.id).toBe(expected);
    editor.transact(({ selection }) => {
      expect(selection.empty).toBe(true);
      expect(selection.$head.parentOffset).toBe(0);
    });
  },
);

it("shrinks a colspan at the logical column while preserving its content and caret", async ({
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
          ],
        },
      },
    ],
  });
  const tableBehavior = editor.getExtension(TableBehaviorExtension);
  assert(tableBehavior);
  const before = editor.getBlock("spanned");
  assert(before?.type === "blockTable");
  const [span, third] = before.content.rows[0].cells;
  editor.setTextCursorPosition("span", "end");

  tableBehavior.deleteColumn({ id: "spanned", columnIndex: 1 });

  const updated = editor.getBlock("spanned");
  assert(updated?.type === "blockTable");
  expect(updated.content.columnWidths).toEqual([120, 240]);
  expect(updated.content.rows).toEqual([
    { cells: [{ ...span, props: { ...span.props, colspan: 1 } }, third] },
  ]);
  expect(editor.getTextCursorPosition().block.id).toBe("span");
  editor.transact(({ selection }) => {
    expect(selection.empty).toBe(true);
    expect(selection.$head.parentOffset).toBe("Spanning".length);
  });
});

it.for([
  ["table", "simple", "blocks"],
  ["blockTable", "blocks", "simple"],
] as const)(
  "sets the width in the explicit %s without changing either table's cells or the caret",
  async ([type, id, otherId], { setupEditor }) => {
    const { editor } = await setupEditor({ schema, initialContent });
    const tableBehavior = editor.getExtension(TableBehaviorExtension);
    assert(tableBehavior);
    const table = editor.getBlock(id);
    assert(table?.type === type);
    const otherTable = editor.getBlock(otherId);
    editor.setTextCursorPosition("caret", "end");

    editor.transact((tr) => {
      const { selection } = tr;
      tableBehavior.setColumnWidth({ id, columnIndex: 0, width: 164.5 });

      expect(tr.steps.map((step) => step.toJSON())).toEqual([
        expect.objectContaining({
          stepType: "attr",
          attr: "colwidth",
          value: [164.5],
        }),
        expect.objectContaining({
          stepType: "attr",
          attr: "colwidth",
          value: [164.5],
        }),
      ]);
      expect(tr.selection.eq(selection)).toBe(true);
    });

    expect(editor.getBlock(id)).toEqual({
      ...table,
      content: { ...table.content, columnWidths: [164.5] },
    });
    expect(editor.getBlock(otherId)).toEqual(otherTable);
  },
);

it("composes width edits through a colspan and updates a rowspan only once", async ({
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
          columnWidths: [undefined, undefined, 240],
          rows: [
            {
              cells: [
                {
                  type: "blockTableCell",
                  props: { colspan: 2, rowspan: 2, backgroundColor: "yellow" },
                  content: [{ id: "span", content: "Spanning" }],
                },
                { type: "blockTableCell" },
              ],
            },
            { cells: [{ type: "blockTableCell" }] },
            {
              cells: [
                { type: "blockTableCell" },
                { type: "blockTableCell" },
                { type: "blockTableCell" },
              ],
            },
          ],
        },
      },
    ],
  });
  const tableBehavior = editor.getExtension(TableBehaviorExtension);
  assert(tableBehavior);
  const table = editor.getBlock("spanned");
  assert(table?.type === "blockTable");
  editor.setTextCursorPosition("span", "end");

  editor.transact((tr) => {
    const { selection } = tr;
    tableBehavior.setColumnWidth({ id: "spanned", columnIndex: 1, width: 175 });
    tableBehavior.setColumnWidth({ id: "spanned", columnIndex: 0, width: 130 });

    expect(tr.steps.map((step) => step.toJSON().value)).toEqual([
      [0, 175],
      [175],
      [130, 175],
      [130],
    ]);
    expect(tr.selection.eq(selection)).toBe(true);
  });

  expect(editor.getBlock("spanned")).toEqual({
    ...table,
    content: { ...table.content, columnWidths: [130, 175, 240] },
  });
  expect(editor.getTextCursorPosition().block.id).toBe("span");
});

it("leaves the transaction unchanged for non-actionable column width requests", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({ schema, initialContent });
  const tableBehavior = editor.getExtension(TableBehaviorExtension);
  assert(tableBehavior);
  editor.removeBlocks(["simple"]);
  tableBehavior.setColumnWidth({ id: "blocks", columnIndex: 0, width: 120 });

  editor.transact((tr) => {
    for (const [id, columnIndex, width] of [
      ["simple", 0, 140],
      ["caret", 0, 140],
      ["blocks", -1, 140],
      ["blocks", 0.5, 140],
      ["blocks", 1, 140],
      ["blocks", 0, 0],
      ["blocks", 0, -1],
      ["blocks", 0, Infinity],
      ["blocks", 0, NaN],
      ["blocks", 0, 120],
    ] as const) {
      tableBehavior.setColumnWidth({ id, columnIndex, width });
    }
    expect(tr.docChanged).toBe(false);
    expect(tr.selectionSet).toBe(false);
  });
});
