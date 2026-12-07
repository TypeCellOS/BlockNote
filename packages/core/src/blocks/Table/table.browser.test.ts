import { Fragment, Slice } from "prosemirror-model";
import { NodeSelection, TextSelection } from "prosemirror-state";
import {
  addRowAfter,
  CellSelection,
  columnResizingPluginKey,
  TableMap,
  tableEditingKey,
} from "prosemirror-tables";
import { assert, expect } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";
import { blockToNode } from "../../api/nodeConversions/blockToNode.js";
import { getNodeById } from "../../api/nodeUtil.js";
import { FilePanelExtension } from "../../extensions/FilePanel/FilePanel.js";
import { FormattingToolbarExtension } from "../../extensions/FormattingToolbar/FormattingToolbar.js";
import { createBlockSpec } from "../../schema/index.js";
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
  { key: "Backspace", block: "left", edge: "start" },
  { key: "Backspace", block: "right", edge: "start" },
  { key: "Delete", block: "left", edge: "end" },
  { key: "Delete", block: "wide", edge: "end" },
  { key: "Backspace", block: "simple", edge: "start" },
  { key: "Delete", block: "simple", edge: "end" },
  { key: "Backspace", block: "inner-first", edge: "start" },
  { key: "Delete", block: "inner-last", edge: "end" },
] as const)(
  "keeps $key at the $edge of $block inside its cell",
  async ({ key, block, edge }, { setupEditor }) => {
    const { editor } = await setupEditor({
      mountType: "dom",
      schema,
      initialContent: [
        {
          id: "parent",
          content: "Parent",
          children: [
            simpleTable,
            { id: "before", content: "Before" },
            initialContent[1],
            { id: "after", content: "After" },
          ],
        },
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
                    content: [
                      { id: "inner-first", content: "Inner first" },
                      { id: "inner-last", content: "Inner last" },
                    ],
                  },
                ],
              },
            ],
          },
        },
        { id: "after-inner-table", content: "After nested table" },
      ],
      "right",
      "after",
    );
    const before = editor.document;
    editor.focus();
    editor.setTextCursorPosition(block, edge);
    const selection = editor.transact((tr) => tr.selection);
    expect(selection).toBeInstanceOf(TextSelection);
    expect(selection.empty).toBe(true);
    expect(selection.$from.parentOffset).toBe(
      edge === "start" ? 0 : selection.$from.parent.content.size,
    );

    await userEvent.keyboard(`{${key}}`);

    expect(editor.document).toEqual(before);
    expect(editor.transact((tr) => tr.selection.eq(selection))).toBe(true);
  },
);

it.for(["prefer-navigate-ui", "prefer-indent"] as const)(
  "Tabs through the nearest block table when the toolbar does not take priority (%s)",
  async (tabBehavior, { setupEditor }) => {
    const { editor } = await setupEditor({
      mountType: "dom",
      schema,
      initialContent,
      tabBehavior,
      disableExtensions:
        tabBehavior === "prefer-navigate-ui" ? ["formattingToolbar"] : [],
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
                    props: { rowspan: 2 },
                    content: [{ id: "inner-first", content: "First" }],
                  },
                ],
              },
              { cells: [] },
              {
                cells: [
                  {
                    type: "blockTableCell",
                    content: [
                      { id: "inner-divider", type: "divider" },
                      { content: "After the divider" },
                    ],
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
    const dom = editor.domElement!;
    const before = dom.ownerDocument.createElement("button");
    const after = dom.ownerDocument.createElement("button");
    dom.before(before);
    dom.after(after);
    const documentBefore = editor.document;
    editor.focus();
    editor.setTextCursorPosition("inner-first", "end");

    await userEvent.keyboard("{Tab}");

    expect(editor.isFocused()).toBe(true);
    editor.transact((tr) => {
      assert(tr.selection instanceof NodeSelection);
      expect(tr.selection.node.type.name).toBe("divider");
      expect(tr.selection.$from.parent.attrs.id).toBe("inner-divider");
    });

    await userEvent.keyboard("{Shift>}{Tab}{/Shift}");

    expect(editor.isFocused()).toBe(true);
    expect(editor.getTextCursorPosition().block.id).toBe("inner-first");
    expect(editor.transact((tr) => tr.selection.$head.parentOffset)).toBe(0);

    await userEvent.keyboard("{Shift>}{Tab}{/Shift}");

    expect(dom.ownerDocument.activeElement).toBe(before);
    editor.focus();
    await userEvent.keyboard("{Tab}");
    expect(editor.isFocused()).toBe(true);
    await userEvent.keyboard("{Tab}");

    expect(dom.ownerDocument.activeElement).toBe(after);
    expect(editor.document).toEqual(documentBefore);
  },
);

it("navigates the grid without indenting or outdenting cell blocks", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    schema,
    initialContent,
  });
  editor.insertBlocks([{ id: "sibling", content: "Sibling" }], "left", "after");
  editor.focus();
  editor.setTextCursorPosition("sibling", "end");

  await userEvent.keyboard("{Tab}");

  expect(editor.getParentBlock("sibling")).toBeUndefined();
  expect(editor.getPrevBlock("sibling")?.id).toBe("left");
  expect(editor.getTextCursorPosition().block.id).toBe("right");

  await userEvent.keyboard("{Tab}");
  expect(editor.getTextCursorPosition().block.id).toBe("wide");

  await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
  expect(editor.getTextCursorPosition().block.id).toBe("right");

  await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
  expect(editor.getTextCursorPosition().block.id).toBe("left");

  editor.insertBlocks([{ id: "nested", content: "Nested" }], "right", "after");
  editor.setTextCursorPosition("nested");
  editor.nestBlock();
  const before = editor.document;
  await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
  expect(editor.document).toEqual(before);
  expect(editor.getParentBlock("nested")?.id).toBe("right");
  expect(editor.getTextCursorPosition().block.id).toBe("left");
});

it.for([
  "bulletListItem",
  "numberedListItem",
  "checkListItem",
  "toggleListItem",
  "taskItem",
] as const)(
  "nests and unnests %s before navigating the nearest grid",
  async (type, { setupEditor }) => {
    const taskItem = createBlockSpec(
      { type: "taskItem", propSchema: {}, content: "inline" },
      {
        meta: { listItem: true },
        render() {
          const dom = document.createElement("p");
          return { dom, contentDOM: dom };
        },
      },
    )();
    const { editor } = await setupEditor({
      mountType: "dom",
      schema: schema.extend({ blockSpecs: { taskItem } }),
      initialContent,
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
                    content: [{ id: "inner-left", content: "Left" }],
                  },
                  {
                    type: "blockTableCell",
                    content: [
                      { id: "parent", type, content: "Parent" },
                      { id: "item", type, content: "Item" },
                    ],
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
    editor.setTextCursorPosition("item", "end");

    await userEvent.keyboard("{Tab}");

    expect(editor.getParentBlock("item")?.id).toBe("parent");
    expect(editor.getTextCursorPosition().block.id).toBe("item");

    await userEvent.keyboard("{Shift>}{Tab}{/Shift}");

    expect(editor.document).toEqual(before);
    expect(editor.getTextCursorPosition().block.id).toBe("item");

    await userEvent.keyboard("{Shift>}{Tab}{/Shift}");

    expect(editor.document).toEqual(before);
    expect(editor.getTextCursorPosition().block.id).toBe("inner-left");
  },
);

it.for(["formattingToolbar", "filePanel"] as const)(
  "yields both directions to native focus while the %s store is open",
  async (menu, { setupEditor, onTestFinished }) => {
    const { editor } = await setupEditor({
      mountType: "dom",
      schema,
      initialContent,
    });
    editor.insertBlocks(
      [
        {
          id: "parent",
          type: "bulletListItem",
          content: "Parent",
          children: [
            { id: "nested", type: "bulletListItem", content: "Nested" },
          ],
        },
        { id: "sibling", type: "bulletListItem", content: "Sibling" },
      ],
      "right",
      "after",
    );
    const dom = editor.domElement!;
    const before = dom.ownerDocument.createElement("button");
    const after = dom.ownerDocument.createElement("button");
    dom.before(before);
    dom.after(after);
    onTestFinished(() => {
      before.remove();
      after.remove();
    });
    const initialDocument = editor.document;

    function openMenu() {
      if (menu === "formattingToolbar") {
        editor.getExtension(FormattingToolbarExtension)!.store.setState(true);
      } else {
        editor.getExtension(FilePanelExtension)!.showMenu("sibling");
      }
    }

    editor.focus();
    editor.setTextCursorPosition("sibling");
    openMenu();
    await userEvent.keyboard("{Tab}");

    expect(dom.ownerDocument.activeElement).toBe(after);
    expect(editor.document).toEqual(initialDocument);
    expect(editor.getTextCursorPosition().block.id).toBe("sibling");

    editor.focus();
    editor.setTextCursorPosition("nested");
    openMenu();
    await userEvent.keyboard("{Shift>}{Tab}{/Shift}");

    expect(dom.ownerDocument.activeElement).toBe(before);
    expect(editor.document).toEqual(initialDocument);
    expect(editor.getTextCursorPosition().block.id).toBe("nested");
  },
);

it("bypasses open menus in prefer-indent mode and falls back when a list cannot indent", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    schema,
    initialContent,
    tabBehavior: "prefer-indent",
  });
  editor.updateBlock("left", { type: "bulletListItem" });
  editor.insertBlocks(
    [{ id: "item", type: "bulletListItem", content: "Item" }],
    "left",
    "after",
  );
  const before = editor.document;
  editor.focus();
  editor.setTextCursorPosition("item");
  editor.getExtension(FormattingToolbarExtension)!.store.setState(true);

  await userEvent.keyboard("{Tab}");

  expect(editor.getParentBlock("item")?.id).toBe("left");
  editor.getExtension(FilePanelExtension)!.showMenu("item");

  await userEvent.keyboard("{Shift>}{Tab}{/Shift}");

  expect(editor.document).toEqual(before);
  editor.setTextCursorPosition("left");
  editor.getExtension(FilePanelExtension)!.showMenu("left");

  await userEvent.keyboard("{Tab}");

  expect(editor.getTextCursorPosition().block.id).toBe("right");
  expect(editor.document).toEqual(before);
});

it.for(["middle", "left"] as const)(
  "uses the head cell for a mixed list selection starting at %s",
  async (start, { setupEditor }) => {
    const { editor } = await setupEditor({
      mountType: "dom",
      schema,
      initialContent,
      tabBehavior: "prefer-indent",
    });
    editor.insertBlocks(
      [
        { id: "middle", content: "Paragraph" },
        { id: "item", type: "bulletListItem", content: "List item" },
      ],
      "right",
      "after",
    );
    const before = editor.document;
    editor.focus();
    editor.setSelection(start, "item");

    await userEvent.keyboard("{Tab}");

    expect(editor.getTextCursorPosition().block.id).toBe("wide");
    expect(editor.document).toEqual(before);
  },
);

it("keeps ordinary paragraph indentation outside a block table", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    schema,
    initialContent: [
      ...initialContent,
      { id: "outside-parent", content: "Parent" },
      { id: "outside-child", content: "Child" },
    ],
  });
  const before = editor.document;
  editor.focus();
  editor.setTextCursorPosition("outside-child");

  await userEvent.keyboard("{Tab}");

  expect(editor.getParentBlock("outside-child")?.id).toBe("outside-parent");

  await userEvent.keyboard("{Shift>}{Tab}{/Shift}");

  expect(editor.document).toEqual(before);
});

it("uses the head cell for Tab instead of indenting code across the table boundary", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    schema,
    tabBehavior: "prefer-indent",
    initialContent: [
      ...initialContent,
      { id: "outside-code", type: "codeBlock", content: "Outside" },
    ],
  });
  editor.updateBlock("left", { type: "codeBlock", content: "Inside" });
  const before = editor.document;
  editor.focus();
  editor.setTextCursorPosition("left", "end");

  await userEvent.keyboard("{Tab}");

  expect(editor.getTextCursorPosition().block.id).toBe("right");
  expect(editor.document).toEqual(before);

  editor.setTextCursorPosition("left", "end");
  const head = editor.transact((tr) => tr.selection.head);
  editor.setTextCursorPosition("outside-code", "end");
  const anchor = editor.transact((tr) => tr.selection.anchor);
  editor.transact((tr) =>
    tr.setSelection(TextSelection.create(tr.doc, anchor, head)),
  );
  expect(
    editor.transact((tr) => [tr.selection.anchor, tr.selection.head]),
  ).toEqual([anchor, head]);

  await userEvent.keyboard("{Tab}");

  expect(editor.getTextCursorPosition().block.id).toBe("right");
  expect(editor.document).toEqual(before);

  editor.setTextCursorPosition("outside-code", "end");
  await userEvent.keyboard("{Tab}");

  expect(editor.getBlock("outside-code")?.content).toEqual([
    { type: "text", text: "Outside  ", styles: {} },
  ]);
});

it.for([
  { from: "first", to: "last", keys: "{Tab}" },
  { from: "last", to: "first", keys: "{Shift>}{Tab}{/Shift}" },
])(
  "skips a non-selectable cell from $from to $to",
  async ({ from, to, keys }, { setupEditor }) => {
    const nonSelectable = createBlockSpec(
      { type: "nonSelectable", propSchema: {}, content: "none" },
      {
        meta: { selectable: false },
        render: () => ({ dom: document.createElement("hr") }),
      },
    )();
    const { editor } = await setupEditor({
      mountType: "dom",
      schema: schema.extend({ blockSpecs: { nonSelectable } }),
      initialContent: [
        {
          type: "blockTable",
          content: {
            type: "blockTableContent",
            rows: [
              {
                cells: [
                  {
                    type: "blockTableCell",
                    content: [{ id: "first", content: "First" }],
                  },
                  {
                    type: "blockTableCell",
                    content: [{ type: "nonSelectable" }],
                  },
                  {
                    type: "blockTableCell",
                    content: [{ id: "last", content: "Last" }],
                  },
                ],
              },
            ],
          },
        },
      ],
    });
    editor.focus();
    editor.setTextCursorPosition(from, "end");

    await userEvent.keyboard(keys);

    expect(editor.isFocused()).toBe(true);
    expect(editor.getTextCursorPosition().block.id).toBe(to);
    expect(editor.transact((tr) => tr.selection.$head.parentOffset)).toBe(0);
  },
);

it("handles Shift+Enter and Enter as an ordinary hard break and block split inside a cell", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    schema,
    initialContent,
  });
  const right = editor.getBlock("right");
  editor.focus();
  editor.setTextCursorPosition("left", "end");

  await userEvent.keyboard("{Shift>}{Enter}{/Shift}tail");

  expect(editor.getBlock("left")?.content).toMatchObject([
    { type: "text", text: "Left\ntail" },
  ]);
  expect(editor.getNextBlock("left")).toBeUndefined();

  await userEvent.keyboard("{ArrowLeft}{ArrowLeft}{Enter}");

  expect(editor.getBlock("left")?.content).toMatchObject([
    { type: "text", text: "Left\nta" },
  ]);
  const next = editor.getNextBlock("left");
  expect(next?.content).toMatchObject([{ type: "text", text: "il" }]);
  expect(editor.getTextCursorPosition().block.id).toBe(next?.id);
  expect(editor.transact((tr) => tr.selection.$head.parentOffset)).toBe(0);
  expect(editor.getBlock("right")).toEqual(right);
});

it("keeps simple-table Tab and Enter navigation in a mixed schema", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    schema,
    initialContent: [
      {
        ...simpleTable,
        content: {
          ...simpleTable.content,
          rows: [
            ...simpleTable.content.rows,
            { cells: ["Below", "Destination"] },
          ],
        },
      },
      initialContent[1],
    ],
  });
  const before = editor.document;
  editor.focus();
  editor.setTextCursorPosition("simple");

  await userEvent.keyboard("{Tab}");
  expect(editor.transact((tr) => tr.selection.$head.parent.textContent)).toBe(
    "Text",
  );

  await userEvent.keyboard("{Enter}");
  expect(editor.transact((tr) => tr.selection.$head.parent.textContent)).toBe(
    "Destination",
  );

  await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
  expect(editor.transact((tr) => tr.selection.$head.parent.textContent)).toBe(
    "Below",
  );
  expect(editor.document).toEqual(before);
});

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
  editor.setTextCursorPosition("right");
  const behavior = editor.getExtension(TableBehaviorExtension);
  assert(behavior);
  const input = { id: "blocks", targetCell: { row: 1, col: 0 } };

  expect(behavior.canSplitCell(input)).toBe(true);
  expect(behavior.splitCell(input)).toBe(true);
  expect(behavior.canSplitCell(input)).toBe(false);
  expect(editor.getTextCursorPosition().block.id).toBe("right");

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

it("merges rich blocks in grid order and splits into editable cells with IDs", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    schema,
    tables: { headers: true, cellTextColor: true, splitCells: true },
    initialContent,
  });
  const behavior = editor.getExtension(TableBehaviorExtension);
  assert(behavior);
  editor.insertBlocks(
    [{ id: "list", type: "bulletListItem", content: "Checklist" }],
    "left",
    "after",
  );
  editor.insertBlocks([{ id: "empty" }], "right", "after");
  const originals = ["left", "list", "right", "empty", "wide"].map((id) =>
    editor.getBlock(id),
  );
  const simple = editor.getBlock("simple");
  expect(
    behavior.setHeaderAtHandle({
      id: "blocks",
      axis: "row",
      targetCell: { row: 0, col: 0 },
      enabled: true,
    }),
  ).toBe(true);
  const input = { id: "blocks", targetCell: { row: 0, col: 0 } };
  behavior.setCellColor({ ...input, attribute: "textColor", color: "red" });
  editor.transact((tr) => {
    const block = getNodeById("blocks", tr.doc);
    assert(block?.node.firstChild);
    const { map } = TableMap.get(block.node.firstChild);
    const start = block.posBeforeNode + 2;
    tr.setSelection(
      CellSelection.create(tr.doc, start + map.at(-1)!, start + map[0]),
    );
  });

  expect(behavior.getMergeDirection()).toBe("vertical");
  expect(behavior.mergeCells()).toBe(true);
  expect(behavior.getMergeDirection()).toBeUndefined();
  const merged = editor.getBlock("blocks");
  assert(merged?.type === "blockTable");
  expect(
    editor.domElement?.querySelector('[data-id="blocks"] th'),
  ).not.toBeNull();
  expect(merged.content.columnWidths).toEqual([100, 120]);
  expect(merged.content.rows.map(({ cells }) => cells.length)).toEqual([1, 0]);
  expect(merged.content.rows[0].cells[0]).toMatchObject({
    props: { colspan: 2, rowspan: 2, textColor: "red" },
    content: originals,
  });

  expect(behavior.splitCell()).toBe(true);
  const split = editor.getBlock("blocks");
  assert(split?.type === "blockTable");
  const [original, ...fillers] = split.content.rows.flatMap(
    ({ cells }) => cells,
  );
  expect(split.content.columnWidths).toEqual([100, 120]);
  expect(
    editor.domElement?.querySelectorAll('[data-id="blocks"] th'),
  ).toHaveLength(4);
  expect(original.content).toEqual(originals);
  expect(fillers).toHaveLength(3);
  expect(new Set(fillers.map(({ content }) => content[0].id)).size).toBe(3);
  for (const cell of fillers) {
    expect(cell).toMatchObject({
      props: { colspan: 1, rowspan: 1, textColor: "red" },
      content: [{ id: expect.any(String), type: "paragraph", content: [] }],
    });
  }
  const fillerId = fillers[0].content[0].id;
  expect(fillerId).toBeTruthy();
  editor.setTextCursorPosition(fillerId);
  editor.insertInlineContent("Editable");
  expect(editor.getBlock(fillerId)?.content).toMatchObject([
    { text: "Editable" },
  ]);
  expect(editor.getBlock("simple")).toEqual(simple);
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
    const { editor } = await setupEditor({
      mountType: "dom",
      schema,
      initialContent,
    });
    const otherId = type === "table" ? "blocks" : "simple";
    const other = editor.getBlock(otherId);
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
    expect(editor.getBlock(otherId)).toEqual(other);
  },
);
