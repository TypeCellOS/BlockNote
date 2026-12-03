import { Fragment, Slice } from "prosemirror-model";
import {
  addRowAfter,
  CellSelection,
  columnResizingPluginKey,
  splitCell,
  tableEditingKey,
} from "prosemirror-tables";
import { assert, expect } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";
import { blockToNode } from "../../api/nodeConversions/blockToNode.js";
import { getNodeById } from "../../api/nodeUtil.js";
import { blockTable, TableBlockSchema } from "../block-table.js";
import { defaultBlockSpecs } from "../defaultBlocks.js";
import { TableBehaviorExtension } from "./TableBehaviorExtension.js";

const schema = TableBlockSchema.create({
  blockSpecs: { ...defaultBlockSpecs, blockTable },
});

const simpleTable = {
  id: "simple",
  type: "table",
  content: {
    type: "tableContent",
    columnWidths: [100, 120],
    rows: [{ cells: ["Inline", "Text"] }],
  },
} satisfies typeof schema.PartialBlock;

const initialContent: (typeof schema.PartialBlock)[] = [
  simpleTable,
  {
    id: "blocks",
    type: "blockTable",
    content: {
      type: "blockTableContent",
      columnWidths: [100, 120],
      rows: [
        {
          cells: [
            {
              type: "blockTableCell",
              content: [{ id: "left", type: "paragraph", content: "Left" }],
            },
            {
              type: "blockTableCell",
              content: [{ id: "right", type: "paragraph", content: "Right" }],
            },
          ],
        },
        {
          cells: [
            {
              type: "blockTableCell",
              props: { colspan: 2 },
              content: [
                { id: "wide", type: "paragraph", content: "Spanning cell" },
              ],
            },
          ],
        },
      ],
    },
  },
];

it.for([
  { key: "Backspace", block: "right", edge: "start" },
  { key: "Delete", block: "left", edge: "end" },
  { key: "Delete", block: "wide", edge: "end" },
  { key: "Backspace", block: "simple", edge: "start" },
  { key: "Backspace", block: "inner-cell", edge: "start" },
] as const)(
  "keeps $key at the $edge of $block inside its cell",
  async ({ key, block, edge }, { setupEditor }) => {
    const { editor } = await setupEditor({
      mountType: "dom",
      schema,
      initialContent: [
        { id: "parent", content: "Parent", children: initialContent },
        { id: "after", content: "After" },
      ],
    });
    editor.insertBlocks(
      [
        {
          type: "blockTable",
          content: {
            type: "blockTableContent",
            rows: [
              {
                cells: [
                  {
                    type: "blockTableCell",
                    content: [{ id: "inner-cell", content: "Inner" }],
                  },
                ],
              },
            ],
          },
        },
      ],
      "right",
      "after",
    );
    const before = editor.document;
    editor.focus();
    editor.setTextCursorPosition(block, edge);
    const selection = editor.transact((tr) => tr.selection);

    await userEvent.keyboard(`{${key}}`);

    expect(editor.document).toEqual(before);
    expect(editor.transact((tr) => tr.selection.eq(selection))).toBe(true);
  },
);

it.for([
  { key: "Backspace", block: "following", edge: "start" },
  { key: "Delete", block: "left", edge: "end" },
] as const)(
  "merges neighboring blocks in a cell with $key",
  async ({ key, block, edge }, { setupEditor }) => {
    const { editor } = await setupEditor({
      mountType: "dom",
      schema,
      initialContent,
    });
    editor.insertBlocks(
      [{ id: "following", content: " follows" }],
      "left",
      "after",
    );
    const otherCell = editor.getBlock("right");
    editor.focus();
    editor.setTextCursorPosition(block, edge);

    await userEvent.keyboard(`{${key}}`);

    expect(editor.getBlock("left")?.content).toMatchObject([
      { type: "text", text: "Left follows" },
    ]);
    expect(editor.getBlock("following")).toBeUndefined();
    expect(editor.getBlock("right")).toEqual(otherCell);
  },
);

it("mounts both roots with shared cells and one pair of table plugins", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    schema,
    initialContent,
  });

  const dom = editor.domElement!;
  expect(dom.querySelector('[data-content-type="table"] td')?.textContent).toBe(
    "Inline",
  );
  expect(
    dom.querySelector('[data-content-type="blockTable"] td [data-id="left"]')
      ?.textContent,
  ).toBe("Left");
  const { plugins } = editor.prosemirrorState;
  for (const key of [tableEditingKey, columnResizingPluginKey]) {
    expect(plugins.filter(({ spec }) => spec.key === key)).toHaveLength(1);
  }
});

it("inserts ordinary empty blocks using the upstream row command", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    schema,
    initialContent,
  });
  editor.setTextCursorPosition("left");

  expect(editor.exec(addRowAfter)).toBe(true);

  const table = editor.getBlock("blocks");
  assert(table?.type === "blockTable");
  expect(table.content.rows.map(({ cells }) => cells.length)).toEqual([
    2, 2, 1,
  ]);
  const ids = table.content.rows[1].cells.map(({ content }) => {
    expect(content).toMatchObject([{ type: "paragraph", content: [] }]);
    const [{ id }] = content;
    expect(id).toBeTruthy();
    expect(editor.getBlock(id)).toEqual(content[0]);
    return id;
  });
  expect(new Set(ids).size).toBe(2);
});

it("restores column widths after prepending a row through table behavior", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    schema,
    initialContent,
  });
  const tableBehavior = editor.getExtension(TableBehaviorExtension);
  assert(tableBehavior);

  tableBehavior.insertRow({ id: "blocks", rowIndex: 0, side: "before" });

  const table = editor.getBlock("blocks");
  assert(table?.type === "blockTable");
  expect(table.content.rows).toHaveLength(3);
  expect(table.content.columnWidths).toEqual([100, 120]);
});

it("splits a spanning cell without replacing its original block", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    schema,
    initialContent,
  });
  const original = editor.getBlock("wide");
  editor.setTextCursorPosition("wide");

  expect(editor.exec(splitCell)).toBe(true);

  const table = editor.getBlock("blocks");
  assert(table?.type === "blockTable");
  expect(table.content.rows[1].cells).toMatchObject([
    { props: { colspan: 1 }, content: [original] },
    {
      props: { colspan: 1 },
      content: [{ id: expect.any(String), type: "paragraph", content: [] }],
    },
  ]);
  expect(table.content.columnWidths).toEqual([100, 120]);
});

it("repairs a cell added by the upstream table editing plugin", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    schema,
    initialContent,
  });
  const simple = editor.getBlock("simple");
  const left = editor.getBlock("left");
  editor.transact((tr) => {
    const table = getNodeById("blocks", tr.doc);
    assert(table);
    const row = table.node.child(0).child(0);
    // Step inside the block container, table root, and row.
    const rowStart = table.posBeforeNode + 3;
    tr.delete(rowStart + row.child(0).nodeSize, rowStart + row.content.size);
  });

  const table = editor.getBlock("blocks");
  assert(table?.type === "blockTable");
  const cells = table.content.rows[0].cells;
  expect(cells).toHaveLength(2);
  expect(cells.map(({ content }) => content[0])).toEqual(
    expect.arrayContaining([
      left,
      expect.objectContaining({
        id: expect.any(String),
        type: "paragraph",
        content: [],
      }),
    ]),
  );
  expect(editor.getBlock("simple")).toEqual(simple);
});

it("pastes a canonical block-cell rectangle through the mounted paste hook", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    schema,
    initialContent,
  });
  const donor = blockToNode(
    {
      type: "blockTable",
      content: {
        type: "blockTableContent",
        columnWidths: [100, 120],
        rows: [
          {
            cells: [
              { type: "blockTableCell", content: [{ content: "One" }] },
              { type: "blockTableCell", content: [{ content: "Two" }] },
            ],
          },
          {
            cells: [
              {
                type: "blockTableCell",
                props: { colspan: 2 },
                content: [{ content: "Cropped" }],
              },
            ],
          },
        ],
      },
    },
    editor.pmSchema,
  ).child(0);
  // Paste a two-row slice into a one-row selection: upstream crops the grid.
  const slice = new Slice(Fragment.from(donor), 0, 0);
  editor.transact((tr) => {
    const table = getNodeById("blocks", tr.doc);
    assert(table);
    const row = table.node.child(0).child(0);
    const rowStart = table.posBeforeNode + 3;
    tr.setSelection(
      CellSelection.create(tr.doc, rowStart, rowStart + row.child(0).nodeSize),
    );
  });

  expect(
    editor.exec((_state, _dispatch, view) => {
      assert(view);
      const event = new ClipboardEvent("paste");
      return (
        view.someProp("handlePaste", (paste) => paste(view, event, slice)) ===
        true
      );
    }),
  ).toBe(true);

  const table = editor.getBlock("blocks");
  assert(table?.type === "blockTable");
  expect(
    table.content.rows.map(({ cells }) =>
      cells.map(({ content }) => content[0].content),
    ),
  ).toMatchObject([
    [[{ text: "One" }], [{ text: "Two" }]],
    [[{ text: "Spanning cell" }]],
  ]);
});

it.for(["table", "blockTable"] as const)(
  "resizes a %s column in the mounted view and document",
  async (type, { setupEditor, positionalMouse, onTestFinished }) => {
    const { editor } =
      type === "table"
        ? await setupEditor({ mountType: "dom", initialContent: [simpleTable] })
        : await setupEditor({ mountType: "dom", schema, initialContent });
    const table = editor.domElement!.querySelector<HTMLTableElement>(
      `[data-content-type="${type}"] table`,
    );
    assert(table);
    const cell = table.rows[0].cells[0];
    const rect = cell.getBoundingClientRect();
    const x = Math.floor(rect.right) - 1;
    const y = Math.floor(rect.top + rect.height / 2);
    await positionalMouse({ type: "move", x, y });
    expect(cell.querySelector(".column-resize-handle")).not.toBeNull();

    const owner = "table-column-resize";
    onTestFinished(() => positionalMouse({ type: "cancel", owner }));
    await positionalMouse(
      { type: "down", owner },
      { type: "move", x: x + 30, y, owner },
      { type: "up", owner },
    );

    const block = editor.getBlock(type === "table" ? "simple" : "blocks");
    assert(block?.type === "table" || block?.type === "blockTable");
    expect(block.content.columnWidths).toEqual([130, 120]);
    expect(table.querySelector("col")?.style.width).toBe("130px");
  },
);
