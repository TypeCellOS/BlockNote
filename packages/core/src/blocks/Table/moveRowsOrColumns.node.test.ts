import { Decoration, DecorationSet } from "prosemirror-view";
import { assert, expect } from "vite-plus/test";
import type {} from "../../../../../tests/vitestSetup.node-fixtures.js";
import { getNodeById } from "../../api/nodeUtil.js";
import { blockTable, TableBlockSchema } from "../block-table.js";
import { defaultBlockSpecs } from "../defaultBlocks.js";
import {
  canMoveRowsOrColumns,
  getReorderDropTarget,
  moveRowsOrColumns,
} from "./moveRowsOrColumns.js";

const schema = TableBlockSchema.create({
  blockSpecs: { ...defaultBlockSpecs, blockTable },
});

it.for(["row", "column"] as const)(
  "moves a rich %s span and retains header positions, nested IDs, the caret, and an untouched annotation",
  async (axis, { setupEditor }) => {
    const spanningCell = {
      type: "blockTableCell" as const,
      props: axis === "row" ? { rowspan: 2 } : { colspan: 2 },
      content: [
        {
          id: "moved-paragraph",
          type: "paragraph" as const,
          content: "Paragraph",
        },
        {
          id: "moved-list",
          type: "bulletListItem" as const,
          content: "List item",
        },
      ],
    };
    const annotatedCell = {
      type: "blockTableCell" as const,
      content: [{ id: "annotated", content: "Annotated" }],
    };
    const [b, c, d] = ["B", "C", "D"].map((text) => ({
      type: "blockTableCell" as const,
      content: [{ content: text }],
    }));
    const { editor } = await setupEditor({
      schema,
      initialContent: [
        {
          id: "rich",
          type: "blockTable",
          content: {
            type: "blockTableContent",
            headerRows: axis === "row" ? 1 : undefined,
            headerCols: axis === "column" ? 1 : undefined,
            columnWidths: axis === "row" ? [90, 110] : [90, 110, 150],
            rows:
              axis === "row"
                ? [
                    { cells: [spanningCell, b] },
                    { cells: [c] },
                    { cells: [annotatedCell, d] },
                  ]
                : [
                    { cells: [spanningCell, annotatedCell] },
                    { cells: [b, c, d] },
                  ],
          },
        },
      ],
    });
    const original = editor.getBlock("rich");
    assert(original?.type === "blockTable");
    editor.setTextCursorPosition("moved-list", "end");

    editor.transact((tr) => {
      const { doc } = tr;
      const anchor = getNodeById("annotated", doc)!.posBeforeNode + 2;
      const annotation = DecorationSet.create(doc, [
        Decoration.inline(anchor, anchor + 9, { class: "annotation" }),
      ]);
      const caretOffset = tr.selection.$head.parentOffset;
      expect(
        moveRowsOrColumns(tr, {
          id: "rich",
          axis,
          source: { row: 0, col: 0 },
          destination: axis === "row" ? { row: 2, col: 0 } : { row: 0, col: 1 },
        }),
      ).toBe(true);

      const [mapped] = annotation.map(tr.mapping, tr.doc).find();
      assert(mapped);
      expect(mapped.from).not.toBe(anchor);
      expect(tr.doc.textBetween(mapped.from, mapped.to)).toBe("Annotated");
      expect(tr.selection.$head.parentOffset).toBe(caretOffset);
      tr.doc.check();
    });

    const moved = editor.getBlock("rich");
    assert(moved?.type === "blockTable");
    expect(moved.content.headerRows).toBe(original.content.headerRows);
    expect(moved.content.headerCols).toBe(original.content.headerCols);
    expect(editor.getTextCursorPosition().block.id).toBe("moved-list");
    if (axis === "row") {
      expect(moved.content.rows).toEqual([
        original.content.rows[2],
        original.content.rows[0],
        original.content.rows[1],
      ]);
    } else {
      expect(moved.content.columnWidths).toEqual([150, 90, 110]);
      expect(moved.content.rows.map(({ cells }) => cells)).toEqual(
        original.content.rows.map(({ cells }) => [
          cells.at(-1),
          ...cells.slice(0, -1),
        ]),
      );
    }

    editor.updateBlock("moved-list", { content: "Still editable" });
    expect(editor.getBlock("moved-list")?.content).toMatchObject([
      { text: "Still editable" },
    ]);
  },
);

it("keeps the first simple-table column as a header when a row is fully covered by rowspans", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    initialContent: [
      {
        id: "simple",
        type: "table",
        content: {
          type: "tableContent",
          headerCols: 1,
          rows: [
            {
              cells: ["A", "B"].map((content) => ({
                type: "tableCell",
                props: { rowspan: 2 },
                content,
              })),
            },
            { cells: [] },
            { cells: ["C", "D"] },
          ],
        },
      },
    ],
  });

  editor.transact((tr) => {
    expect(
      moveRowsOrColumns(tr, {
        id: "simple",
        axis: "column",
        source: { row: 0, col: 0 },
        destination: { row: 0, col: 1 },
      }),
    ).toBe(true);

    const table = getNodeById("simple", tr.doc)?.node.firstChild;
    assert(table);
    expect(
      table.children.map((row) =>
        row.children.map((cell) => [cell.textContent, cell.type.name]),
      ),
    ).toEqual([
      [
        ["B", "tableHeader"],
        ["A", "tableCell"],
      ],
      [],
      [
        ["D", "tableHeader"],
        ["C", "tableCell"],
      ],
    ]);
  });
});

it.for(["row", "column"] as const)(
  "rejects a %s move when another cell crosses the source or drop boundary",
  async (axis, { setupEditor }) => {
    const spanningCell = {
      type: "tableCell",
      props: axis === "row" ? { rowspan: 2 } : { colspan: 2 },
      content: "Spanning",
    } as const;
    const [sourceCell, targetCell, x, z] = ["Source", "Target", "X", "Z"].map(
      (content) => ({ type: "tableCell" as const, content }),
    );
    const { editor } = await setupEditor({
      schema,
      initialContent: [
        {
          id: "simple",
          type: "table",
          content: {
            type: "tableContent",
            rows:
              axis === "row"
                ? [
                    { cells: [sourceCell, x] },
                    { cells: [targetCell, spanningCell] },
                    { cells: [z] },
                  ]
                : [
                    { cells: [sourceCell, targetCell, z] },
                    { cells: [x, spanningCell] },
                  ],
          },
        },
      ],
    });
    const source = { row: 0, col: 0 };
    const target = axis === "row" ? { row: 1, col: 0 } : { row: 0, col: 1 };
    const merged = { row: 1, col: 1 };
    const input = {
      id: "simple",
      axis,
      source,
      destination: target,
    };
    editor.transact((tr) => {
      expect(canMoveRowsOrColumns(tr.doc, input)).toBe(true);
      expect(canMoveRowsOrColumns(tr.doc, { ...input, source: target })).toBe(
        false,
      );
      expect(getReorderDropTarget(tr.doc, input)).toBeUndefined();
      expect(moveRowsOrColumns(tr, input)).toBe(false);
      expect(tr.steps).toHaveLength(0);
    });
    // Hovering the merged cell itself selects its full, safe span.
    editor.transact((tr) => {
      expect(moveRowsOrColumns(tr, { ...input, destination: merged })).toBe(
        true,
      );
    });
  },
);
