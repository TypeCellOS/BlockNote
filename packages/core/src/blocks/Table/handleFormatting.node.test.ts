import { CellSelection, TableMap } from "prosemirror-tables";
import { assert, expect } from "vite-plus/test";
import type {} from "../../../../../tests/vitestSetup.node-fixtures.js";
import { getNodeById } from "../../api/nodeUtil.js";
import type { TableCellProps } from "../../schema/blocks/types.js";
import { blockTable, TableBlockSchema } from "../block-table.js";
import { defaultBlockSpecs } from "../defaultBlocks.js";
import { TableBehaviorExtension } from "./TableBehaviorExtension.js";

const schema = TableBlockSchema.create({
  blockSpecs: { ...defaultBlockSpecs, blockTable },
});

function makeTable(type: "table" | "blockTable") {
  const rows: { text: string; props?: Partial<TableCellProps> }[][] = [
    [
      { text: "A", props: { rowspan: 2, textColor: "blue" } },
      { text: "B", props: { colspan: 2 } },
    ],
    [{ text: "C" }, { text: "D" }],
    [{ text: "E" }, { text: "F" }, { text: "G" }],
  ];
  const headers = {
    headerRows: 1,
    headerCols: 1,
    columnWidths: [100, 120, 140],
  };
  return type === "table"
    ? ({
        id: "target",
        type,
        content: {
          ...headers,
          type: "tableContent",
          rows: rows.map((row) => ({
            cells: row.map(({ text, props }) => ({
              type: "tableCell",
              props,
              content: [text],
            })),
          })),
        },
      } satisfies typeof schema.PartialBlock)
    : ({
        id: "target",
        type,
        content: {
          ...headers,
          type: "blockTableContent",
          rows: rows.map((row) => ({
            cells: row.map(({ text, props }) => ({
              type: "blockTableCell",
              props,
              content: [
                { id: text, type: "paragraph", content: text },
                ...(text === "A"
                  ? [
                      {
                        id: "list",
                        type: "bulletListItem" as const,
                        content: "Preserve the list",
                      },
                    ]
                  : []),
              ],
            })),
          })),
        },
      } satisfies typeof schema.PartialBlock);
}

it.for(["table", "blockTable"] as const)(
  "colors only the targeted %s cell in a grid with spans and respects each color setting",
  async (family, { setupEditor }) => {
    const { editor } = await setupEditor({
      schema,
      tables: { cellTextColor: false, cellBackgroundColor: true },
      initialContent: [makeTable(family)],
    });
    const behavior = editor.getExtension(TableBehaviorExtension);
    const before = editor.getBlock("target");
    assert(before?.type === family && behavior);
    const target = {
      id: "target",
      axis: "cell" as const,
      targetCell: { row: 1, col: 0 },
    };
    editor.setTextCursorPosition(family === "table" ? "target" : "list");
    const selection = editor.transact((tr) => tr.selection);

    expect(behavior.getHandleColors(target)).toEqual({
      backgroundColor: "default",
    });
    expect(
      behavior.setHandleColor({
        ...target,
        attribute: "textColor",
        color: "red",
      }),
    ).toBe(false);
    expect(
      behavior.setHandleColor({
        ...target,
        attribute: "backgroundColor",
        color: "yellow",
      }),
    ).toBe(true);

    const after = editor.getBlock("target");
    assert(after?.type === family);
    expect(behavior.getHandleColors(target)).toEqual({
      backgroundColor: "yellow",
    });
    const original = before.content.rows[1].cells[0];
    assert(!Array.isArray(original));
    expect(after.content.rows[1].cells[0]).toEqual({
      ...original,
      props: {
        ...original.props,
        backgroundColor: "yellow",
      },
    });
    expect(after.content.rows[0]).toEqual(before.content.rows[0]);
    expect(after.content.rows[1].cells[1]).toEqual(
      before.content.rows[1].cells[1],
    );
    expect(editor.transact((tr) => tr.selection.eq(selection))).toBe(true);
  },
);

it.for([
  ["table", "row"],
  ["table", "column"],
  ["blockTable", "row"],
  ["blockTable", "column"],
] as const)(
  "turns off the first %s header %s and round-trips the remaining headers and merged cells",
  async ([family, axis], { setupEditor }) => {
    const tables = { headers: true };
    const { editor } = await setupEditor({
      schema,
      tables,
      initialContent: [makeTable(family)],
    });
    const before = editor.getBlock("target");
    const behavior = editor.getExtension(TableBehaviorExtension);
    assert(before?.type === family && behavior);
    expect(before.content).toMatchObject({
      headerRows: 1,
      headerCols: 1,
      rows: [
        { cells: [{ props: { rowspan: 2 } }, { props: { colspan: 2 } }] },
        { cells: [{}, {}] },
        { cells: [{}, {}, {}] },
      ],
    });
    const header = axis === "row" ? "headerRows" : "headerCols";
    const expected = {
      ...before,
      content: { ...before.content, [header]: undefined },
    };
    const expectedHeaderCells =
      axis === "column"
        ? [
            [true, true],
            [false, false],
            [false, false, false],
          ]
        : [
            [true, false],
            [false, false],
            [true, false, false],
          ];

    const target = { id: "target", axis, targetCell: { row: 0, col: 0 } };
    const afterFirstLine = { ...target, targetCell: { row: 1, col: 0 } };
    expect(behavior.getHeaderAtHandle(afterFirstLine)).toBeUndefined();
    expect(behavior.getHeaderAtHandle(target)).toBe(true);
    editor.setTextCursorPosition(family === "blockTable" ? "list" : "target");
    editor.transact((tr) => {
      const { selection } = tr;
      const pos = selection.head;
      expect(behavior.setHeaderAtHandle({ ...target, enabled: false })).toBe(
        true,
      );
      expect(tr.mapping.mapResult(pos).deletedAcross).toBe(false);
      expect(tr.selection.eq(selection)).toBe(true);
      expect(behavior.setHeaderAtHandle({ ...target, enabled: false })).toBe(
        false,
      );
      const table = getNodeById("target", tr.doc)?.node.firstChild;
      assert(table);
      const headerCells = table.content.content.map((row) =>
        row.content.content.map((cell) => cell.type.name === "tableHeader"),
      );
      expect(headerCells).toEqual(expectedHeaderCells);
      tr.doc.check();
    });

    expect(behavior.getHeaderAtHandle(target)).toBe(false);
    expect(
      behavior.getHeaderAtHandle({
        ...target,
        axis: axis === "row" ? "column" : "row",
      }),
    ).toBe(true);
    const after = editor.getBlock("target");
    expect(after).toEqual(expected);
    const { editor: reopened } = await setupEditor({
      schema,
      tables,
      initialContent: JSON.parse(JSON.stringify([after])),
    });
    expect(reopened.getBlock("target")).toEqual(expected);
    reopened.transact((tr) => {
      const reopenedTable = getNodeById("target", tr.doc)?.node.firstChild;
      assert(reopenedTable);
      expect(
        reopenedTable.children.map((row) =>
          row.children.map((cell) => cell.type.name === "tableHeader"),
        ),
      ).toEqual(expectedHeaderCells);
    });
    expect(behavior.setHeaderAtHandle({ ...target, enabled: true })).toBe(true);
    expect(editor.getBlock("target")).toEqual(before);
  },
);

it("counts a row covered by header cells that span down from the first row", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    schema,
    tables: { headers: true },
    initialContent: [
      {
        id: "target",
        type: "table",
        content: {
          type: "tableContent",
          headerCols: 1,
          rows: [
            {
              cells: ["A", "B"].map((text) => ({
                type: "tableCell",
                props: { rowspan: 2 },
                content: [text],
              })),
            },
            { cells: [] },
            { cells: ["C", "D"] },
          ],
        },
      },
    ],
  });
  const before = editor.getBlock("target");
  const behavior = editor.getExtension(TableBehaviorExtension);
  assert(before?.type === "table" && behavior);
  const handle = { id: "target", targetCell: { row: 0, col: 0 } };
  expect(behavior.getHeaderAtHandle({ ...handle, axis: "column" })).toBe(true);
  expect(
    behavior.setHeaderAtHandle({ ...handle, axis: "row", enabled: true }),
  ).toBe(true);
  expect(editor.getBlock("target")).toEqual({
    ...before,
    content: { ...before.content, headerRows: 2 },
  });
});

it.for([
  ["table", "row", { row: 0, col: 0 }, [["A", "B"], ["C", "D"], []]],
  ["table", "column", { row: 0, col: 1 }, [["B"], ["C", "D"], ["F", "G"]]],
  ["blockTable", "row", { row: 0, col: 0 }, [["A", "B"], ["C", "D"], []]],
  ["blockTable", "column", { row: 0, col: 1 }, [["B"], ["C", "D"], ["F", "G"]]],
] as const)(
  "colors a %s %s handle across the hovered cell's full span",
  async ([family, axis, targetCell, colored], { setupEditor }) => {
    const { editor } = await setupEditor({
      schema,
      tables: { cellTextColor: true, cellBackgroundColor: true },
      initialContent: [{ id: "before", content: "Before" }, makeTable(family)],
    });
    const before = editor.getBlock("target");
    const behavior = editor.getExtension(TableBehaviorExtension);
    assert(before?.type === family && behavior);
    const target = { id: "target", axis, targetCell };
    const initialColors = { textColor: "default", backgroundColor: "default" };
    expect(behavior.getHandleColors(target)).toEqual(initialColors);
    editor.setTextCursorPosition(family === "blockTable" ? "list" : "before");

    editor.transact((tr) => {
      editor.updateBlock("before", {
        content: "An earlier edit in this transaction",
      });
      const { selection } = tr;
      const firstStep = tr.steps.length;
      const write = {
        ...target,
        attribute: "backgroundColor",
        color: "yellow",
      } as const;
      expect(behavior.setHandleColor(write)).toBe(true);
      expect(behavior.setHandleColor(write)).toBe(false);
      expect(tr.steps.length - firstStep).toBe(colored.flat().length);
      expect(tr.mapping.slice(firstStep).map(selection.head)).toBe(
        selection.head,
      );
      expect(tr.selection.eq(selection)).toBe(true);
    });
    expect(behavior.getHandleColors(target)).toEqual({
      ...initialColors,
      backgroundColor: "yellow",
    });
    const updated = editor.getBlock("target");
    assert(updated?.type === family);
    const coordinates = [
      ["A", "B"],
      ["C", "D"],
      ["E", "F", "G"],
    ];
    expect(updated).toEqual({
      ...before,
      content: {
        ...before.content,
        rows: before.content.rows.map(({ cells }, row) => ({
          cells: cells.map((cell, col) => {
            assert(
              typeof cell === "object" &&
                !Array.isArray(cell) &&
                "props" in cell,
            );
            const affected = colored[row].some(
              (label) => label === coordinates[row][col],
            );
            return affected
              ? { ...cell, props: { ...cell.props, backgroundColor: "yellow" } }
              : cell;
          }),
        })),
      },
    });
  },
);

it("respects color and header options and rejects stale handle targets", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    schema,
    tables: { cellTextColor: true },
    initialContent: [makeTable("blockTable")],
  });
  const behavior = editor.getExtension(TableBehaviorExtension);
  assert(behavior);
  const handle = {
    id: "target",
    axis: "row",
    targetCell: { row: 0, col: 0 },
  } as const;
  expect(behavior.getHeaderAtHandle(handle)).toBeUndefined();
  expect(behavior.setHeaderAtHandle({ ...handle, enabled: false })).toBe(false);
  expect(behavior.getHandleColors(handle)).toEqual({ textColor: "default" });
  expect(
    behavior.setHandleColor({
      ...handle,
      attribute: "backgroundColor",
      color: "yellow",
    }),
  ).toBe(false);
  expect(
    behavior.setHandleColor({
      ...handle,
      targetCell: { row: 1, col: 0 },
      attribute: "textColor",
      color: "red",
    }),
  ).toBe(true);
  const updated = editor.getBlock("target");
  assert(updated?.type === "blockTable");
  expect(
    updated.content.rows.map(({ cells }) =>
      cells.map((cell) => cell.props.textColor),
    ),
  ).toEqual([
    ["red", "default"],
    ["red", "red"],
    ["default", "default", "default"],
  ]);
  expect(
    behavior.getHandleColors({ ...handle, targetCell: { row: 1, col: 0 } }),
  ).toEqual({ textColor: "red" });
  expect(
    behavior.getHandleColors({ ...handle, targetCell: { row: 0, col: 2 } }),
  ).toBeUndefined();
  editor.removeBlocks(["target"]);
  expect(behavior.getHandleColors(handle)).toBeUndefined();
  expect(
    behavior.setHandleColor({
      ...handle,
      attribute: "textColor",
      color: "red",
    }),
  ).toBe(false);
});

it("keeps a rectangular cell selection when formatting its cells", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    schema,
    tables: { headers: true, cellBackgroundColor: true },
    initialContent: [makeTable("blockTable")],
  });
  const behavior = editor.getExtension(TableBehaviorExtension);
  assert(behavior);
  const handle = {
    id: "target",
    axis: "row",
    targetCell: { row: 0, col: 0 },
  } as const;
  editor.transact((tr) => {
    const target = getNodeById("target", tr.doc);
    const table = target?.node.firstChild;
    assert(target && table);
    const map = TableMap.get(table);
    const start = target.posBeforeNode + 2;
    const selection = CellSelection.create(
      tr.doc,
      start + map.map[1],
      start + map.map[4],
    );
    tr.setSelection(selection);
    expect(behavior.setHeaderAtHandle({ ...handle, enabled: false })).toBe(
      true,
    );
    expect(
      behavior.setHandleColor({
        ...handle,
        attribute: "backgroundColor",
        color: "yellow",
      }),
    ).toBe(true);
    expect(tr.selection.eq(selection)).toBe(true);
  });
});
