import { assert, expect } from "vite-plus/test";
import type {} from "../../../../../tests/vitestSetup.node-fixtures.js";
import { blockTable } from "../block-table.js";
import { BlockNoteSchema } from "../BlockNoteSchema.js";
import { TableBehaviorExtension } from "./TableBehaviorExtension.js";

const schema = BlockNoteSchema.create().extend({ blockSpecs: { blockTable } });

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

  expect(behavior.resizeTableEdge("rich", "row", 100_000)).toBe(false);
  expect(behavior.resizeTableEdge("simple", "column", 100_000)).toBe(false);
  expect(editor.document).toEqual(before);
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
  "inserts an empty row and column in the explicit %s without moving the unrelated caret",
  async ([type, id, otherId], { setupEditor }) => {
    const { editor } = await setupEditor({ schema, initialContent });
    const tableBehavior = editor.getExtension(TableBehaviorExtension);
    assert(tableBehavior);
    const target = editor.getBlock(id);
    assert(target?.type === type);
    const otherTable = editor.getBlock(otherId);
    editor.setTextCursorPosition("caret", "end");
    editor.isEditable = false;
    const emptyCell =
      type === "table"
        ? { type: "tableCell", content: [] }
        : {
            type: "blockTableCell",
            content: [{ type: "paragraph", content: [] }],
          };

    expect(tableBehavior.insertRow({ id, rowIndex: 0, side: "after" })).toBe(
      true,
    );
    const withRow = editor.getBlock(id);
    assert(withRow?.type === type);
    const [first, inserted, last] = withRow.content.rows;
    expect([first, last]).toEqual(target.content.rows);
    expect(inserted.cells).toMatchObject([emptyCell]);

    tableBehavior.insertColumn({ id, columnIndex: 0, side: "before" });
    const updated = editor.getBlock(id);
    assert(updated?.type === type);
    expect(updated.content.columnWidths).toEqual([undefined, undefined]);
    expect(updated.content.rows).toHaveLength(3);
    for (const [index, { cells }] of updated.content.rows.entries()) {
      expect(cells).toHaveLength(2);
      expect(cells[0]).toMatchObject(emptyCell);
      expect(cells[1]).toEqual(withRow.content.rows[index].cells[0]);
    }
    expect(editor.getBlock(otherId)).toEqual(otherTable);
    expect(editor.getTextCursorPosition().block.id).toBe("caret");
    editor.transact(({ selection }) => {
      expect(selection.empty).toBe(true);
      expect(selection.$head.parentOffset).toBe("Keep this caret".length);
    });
  },
);

it("adds no steps and leaves the selection alone for invalid table edits", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({ schema, initialContent });
  const tableBehavior = editor.getExtension(TableBehaviorExtension);
  assert(tableBehavior);
  tableBehavior.setColumnWidth({ id: "blocks", columnIndex: 0, width: 120 });

  editor.transact((tr) => {
    editor.removeBlocks(["simple"]);
    const { selection, steps } = tr;
    const stepCount = steps.length;
    for (const [id, index] of [
      ["missing", 0],
      ["simple", 0],
      ["caret", 0],
      ["blocks", -1],
      ["blocks", 0.5],
      ["blocks", 2],
    ] as const) {
      expect(
        tableBehavior.insertRow({ id, rowIndex: index, side: "after" }),
      ).toBe(false);
      expect(tableBehavior.deleteRow({ id, rowIndex: index })).toBe(false);
      tableBehavior.insertColumn({ id, columnIndex: index, side: "after" });
      tableBehavior.deleteColumn({ id, columnIndex: index });
      tableBehavior.setColumnWidth({ id, columnIndex: index, width: 140 });
    }
    // Column 1 is already out of bounds, even though row 1 is valid.
    tableBehavior.insertColumn({ id: "blocks", columnIndex: 1, side: "after" });
    tableBehavior.deleteColumn({ id: "blocks", columnIndex: 1 });
    tableBehavior.setColumnWidth({ id: "blocks", columnIndex: 1, width: 140 });
    for (const width of [0, -1, Infinity, NaN, 120]) {
      tableBehavior.setColumnWidth({ id: "blocks", columnIndex: 0, width });
    }
    expect(tr.steps).toHaveLength(stepCount);
    expect(tr.selection.eq(selection)).toBe(true);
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
    schema: BlockNoteSchema.create()
      .except({ blockSpecs: ["table"] })
      .extend({ blockSpecs: { blockTable } }),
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

it.for(["before", "after"] as const)(
  "inserts a body row %s after the table moves, keeping headers and widths",
  async (side, { setupEditor }) => {
    const columnWidths = [240, 240];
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
            columnWidths,
            rows: [
              { cells: ["Plan", "Progress"] },
              { cells: ["Launch", "Ready"] },
            ],
          },
        },
      ],
    });
    const behavior = editor.getExtension(TableBehaviorExtension)!;
    const before = editor.getBlock("simple");
    assert(before?.type === "table");
    const [header, body] = before.content.rows;
    editor.insertBlocks([{ content: "Inserted" }], "simple", "before");

    behavior.insertAtHandle({
      id: "simple",
      axis: "row",
      targetCell: { row: 1, col: 0 },
      side,
    });

    const after = editor.getBlock("simple");
    assert(after?.type === "table");
    const emptyRow = {
      cells: Array(2).fill(
        expect.objectContaining({ type: "tableCell", content: [] }),
      ),
    };
    expect(after.content).toMatchObject({
      headerRows: 1,
      columnWidths,
      rows:
        side === "before" ? [header, emptyRow, body] : [header, body, emptyRow],
    });
  },
);

it("adds outside and deletes the spans anchored by rich cells", async ({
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
            {
              cells: [
                {
                  type: "blockTableCell",
                  props: { rowspan: 2 },
                  content: [{ id: "keep-rich", content: "Keep" }],
                },
                { type: "blockTableCell" },
                { type: "blockTableCell" },
              ],
            },
            {
              cells: [
                {
                  type: "blockTableCell",
                  props: { colspan: 2 },
                  content: [{ id: "remove-rich", content: "Remove" }],
                },
              ],
            },
          ],
        },
      },
    ],
  });
  const behavior = editor.getExtension(TableBehaviorExtension)!;
  const column = {
    id: "rich",
    axis: "column",
    targetCell: { row: 1, col: 0 },
  } as const;
  const row = {
    id: "rich",
    axis: "row",
    targetCell: { row: 0, col: 0 },
  } as const;
  function rows() {
    const table = editor.getBlock("rich");
    assert(table?.type === "blockTable");
    return table.content.rows;
  }
  function expectInsertedParagraph(row: number, column: number) {
    const { content } = rows()[row].cells[column];
    expect(content).toMatchObject([
      { id: expect.stringMatching(/.+/), type: "paragraph", content: [] },
    ]);
    expect(editor.getBlock(content[0].id)).toEqual(content[0]);
  }

  behavior.insertAtHandle({ ...column, side: "after" });
  expect(rows()[1].cells[0].props.colspan).toBe(2);
  expectInsertedParagraph(1, 1);
  expect(behavior.deleteAtHandle(column)).toBe(true);
  expect(editor.getBlock("remove-rich")).toBeUndefined();
  expect(editor.getBlock("keep-rich")?.content).toEqual([
    { type: "text", text: "Keep", styles: {} },
  ]);
  expect(rows()[0].cells).toHaveLength(2);

  behavior.insertAtHandle({ ...row, side: "after" });
  expect(rows().map(({ cells }) => cells.length)).toEqual([2, 1, 2]);
  expectInsertedParagraph(2, 0);
  expect(behavior.deleteAtHandle(row)).toBe(true);
  expect(rows()).toHaveLength(1);
  expect(editor.getBlock("keep-rich")).toBeUndefined();
});

it("inserts and deletes columns across the full span of a simple cell", async ({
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
            { cells: ["A", "B", "C", "D"] },
            {
              cells: [
                { type: "tableCell", content: ["E"] },
                { type: "tableCell", props: { colspan: 2 }, content: ["F"] },
                { type: "tableCell", content: ["G"] },
              ],
            },
          ],
        },
      },
    ],
  });
  const behavior = editor.getExtension(TableBehaviorExtension)!;
  const target = {
    id: "simple",
    axis: "column",
    targetCell: { row: 1, col: 1 },
  } as const;
  function rows() {
    const table = editor.getBlock("simple");
    assert(table?.type === "table");
    return table.content.rows;
  }
  const [
    {
      cells: [a, b, c, d],
    },
    {
      cells: [e, , g],
    },
  ] = rows();
  const empty = expect.objectContaining({ type: "tableCell", content: [] });

  behavior.insertAtHandle({ ...target, side: "after" });
  expect(rows()[0].cells).toEqual([a, b, c, empty, d]);
  expect(behavior.deleteAtHandle(target)).toBe(true);
  expect(rows()[0].cells).toEqual([a, empty, d]);
  expect(rows()[1].cells).toEqual([e, empty, g]);
});

it("uses the current rich table inside a transaction and ignores a removed target", async ({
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
            {
              cells: [
                {
                  type: "blockTableCell",
                  content: [{ id: "nested", content: "Original" }],
                },
              ],
            },
          ],
        },
      },
      {
        id: "other",
        type: "table",
        content: { type: "tableContent", rows: [{ cells: ["Keep"] }] },
      },
    ],
  });
  const behavior = editor.getExtension(TableBehaviorExtension)!;
  const target = {
    id: "rich",
    axis: "row",
    targetCell: { row: 0, col: 0 },
  } as const;
  const column = { ...target, axis: "column" } as const;
  const other = editor.getBlock("other");
  expect(behavior.deleteAtHandle(target)).toBe(false);
  expect(behavior.deleteAtHandle(column)).toBe(false);

  editor.transact(() => {
    editor.insertBlocks([{ content: "Before" }], "rich", "before");
    editor.updateBlock("nested", { content: "Updated" });
    behavior.insertAtHandle({ ...target, side: "after" });
  });
  const rich = editor.getBlock("rich");
  assert(rich?.type === "blockTable");
  expect(rich.content.rows).toHaveLength(2);
  expect(rich.content.rows[0].cells[0].content[0]).toMatchObject({
    id: "nested",
    content: [{ text: "Updated" }],
  });

  editor.transact(() => {
    editor.removeBlocks(["rich"]);
    behavior.insertAtHandle({ ...column, side: "after" });
    expect(behavior.deleteAtHandle(target)).toBe(false);
  });
  expect(editor.getBlock("rich")).toBeUndefined();
  expect(editor.getBlock("other")).toEqual(other);
});

it.for(["read-only", "editing lock"] as const)(
  "leaves a rich table unchanged when editing is disabled by %s",
  async (mode, { setupEditor }) => {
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
              { cells: [{ type: "blockTableCell" }] },
            ],
          },
        },
      ],
    });
    const behavior = editor.getExtension(TableBehaviorExtension)!;
    const target = {
      id: "rich",
      axis: "row",
      targetCell: { row: 0, col: 0 },
    } as const;
    const before = editor.document;
    const release =
      mode === "editing lock" ? editor.acquireEditingLock() : undefined;
    if (!release) {
      editor.isEditable = false;
    }

    behavior.insertAtHandle({ ...target, side: "after" });
    expect(behavior.deleteAtHandle(target)).toBe(false);
    expect(editor.document).toEqual(before);
    release?.();
  },
);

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
  ["row", 0, "second"],
  ["row", 1, "first"],
  ["row", 0, "after"],
  ["column", 0, "second"],
  ["column", 1, "first"],
  ["column", 0, "after"],
] as const)(
  "moves the caret in deleted %s %i to %s",
  async ([axis, index, expected], { setupEditor }) => {
    const cells = (expected === "after" ? ["first"] : ["first", "second"]).map(
      (id) => ({
        type: "blockTableCell" as const,
        content: [{ id, content: id }],
      }),
    );
    const { editor } = await setupEditor({
      schema,
      initialContent: [
        { content: "Before" },
        {
          id: "target",
          type: "blockTable",
          content: {
            type: "blockTableContent",
            rows:
              axis === "row"
                ? cells.map((cell) => ({ cells: [cell] }))
                : [{ cells }],
          },
        },
        { id: "after", content: "After" },
      ],
    });
    const tableBehavior = editor.getExtension(TableBehaviorExtension);
    assert(tableBehavior);
    const deleted = cells[index].content[0].id;
    editor.setTextCursorPosition(deleted, "end");

    if (axis === "row") {
      tableBehavior.deleteRow({ id: "target", rowIndex: index });
    } else {
      tableBehavior.deleteColumn({ id: "target", columnIndex: index });
    }

    expect(editor.getBlock(deleted)).toBeUndefined();
    if (expected === "after") {
      expect(editor.getBlock("target")).toBeUndefined();
    }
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

      expect(
        tr.steps.map((step) => {
          const { stepType, attr, value } = step.toJSON();
          return { stepType, attr, value };
        }),
      ).toEqual(
        Array(2).fill({ stepType: "attr", attr: "colwidth", value: [164.5] }),
      );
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
