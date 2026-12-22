import { GapCursor } from "prosemirror-gapcursor";
import type { Node } from "prosemirror-model";
import { TextSelection } from "prosemirror-state";
import { CellSelection, mergeCells, tableEditing } from "prosemirror-tables";
import { describe, expect } from "vite-plus/test";

import { TableBehaviorExtension } from "./TableBehaviorExtension.js";
import { mapTableCell } from "../../util/table.js";
import type { PartialBlock } from "../defaultBlocks.js";

function tableWithRows(rows: string[][]): PartialBlock {
  return {
    type: "table",
    content: {
      type: "tableContent",
      rows: rows.map((cells) => ({ cells })),
    },
  };
}

function textPosition(doc: Node, text: string): number {
  let position: number | undefined;
  doc.descendants((node, pos) => {
    if (position === undefined && node.isText && node.text === text) {
      position = pos;
    }
  });
  if (position === undefined) {
    throw new Error(`Missing test text: ${text}`);
  }
  return position;
}

describe("TableBehaviorExtension.getCellSelection", () => {
  it("reports both selected cells beside a rowspan", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      initialContent: [
        {
          id: "grid",
          type: "table",
          content: {
            type: "tableContent",
            rows: [
              {
                cells: [
                  { type: "tableCell", props: { rowspan: 2 }, content: ["A"] },
                  { type: "tableCell", content: ["B"] },
                ],
              },
              { cells: ["C"] },
            ],
          },
        },
      ],
    });
    const behavior = editor.getExtension(TableBehaviorExtension)!;
    expect(
      behavior.setCellSelection({
        id: "grid",
        anchor: { row: 0, col: 1 },
        head: { row: 1, col: 0 },
      }),
    ).toBe(true);

    expect(behavior.getCellSelection()?.cells).toEqual([
      { row: 0, col: 1 },
      { row: 1, col: 0 },
    ]);
  });

  it("does not report a text range spanning two tables as a single-table selection", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      initialContent: [
        tableWithRows([["First table"]]),
        tableWithRows([["Second table"]]),
      ],
    });
    const behavior = editor.getExtension(TableBehaviorExtension)!;
    editor.transact((tr) =>
      tr.setSelection(
        TextSelection.create(
          tr.doc,
          textPosition(tr.doc, "First table") + 1,
          textPosition(tr.doc, "Second table") + 1,
        ),
      ),
    );

    expect(behavior.getCellSelection()).toBeUndefined();
  });

  it("returns undefined for a gap cursor left of a leading table without crashing", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      initialContent: [tableWithRows([["Cell 1", "Cell 2"]])],
    });
    const behavior = editor.getExtension(TableBehaviorExtension)!;
    editor.transact((tr) => tr.setSelection(new GapCursor(tr.doc.resolve(0))));

    expect(behavior.getCellSelection()).toBeUndefined();
  });

  it("returns undefined for a gap cursor next to a nested block without crashing", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      initialContent: [
        tableWithRows([["Cell 1", "Cell 2"]]),
        {
          type: "paragraph",
          content: "Parent",
          children: [{ type: "paragraph", content: "Nested" }],
        },
      ],
    });
    const behavior = editor.getExtension(TableBehaviorExtension)!;
    editor.transact((tr) => {
      // A left-margin click can place a gap cursor just before nested text.
      const pos = textPosition(tr.doc, "Nested") - 1;
      tr.setSelection(new GapCursor(tr.doc.resolve(pos)));
    });

    expect(behavior.getCellSelection()).toBeUndefined();
  });

  it("returns the cell indices for a text selection inside a cell", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      initialContent: [
        tableWithRows([
          ["Cell 1", "Cell 2"],
          ["Cell 3", "Cell 4"],
        ]),
      ],
    });
    const behavior = editor.getExtension(TableBehaviorExtension)!;
    editor.transact((tr) => {
      const pos = textPosition(tr.doc, "Cell 4") + 1;
      tr.setSelection(TextSelection.create(tr.doc, pos));
    });

    expect(behavior.getCellSelection()?.from).toEqual({ row: 1, col: 1 });
    expect(behavior.getCellSelection()?.to).toEqual({ row: 1, col: 1 });
  });
});

describe("Merging table cells", () => {
  it("merges every cell into one cell without adding a column", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      initialContent: [
        tableWithRows([
          ["Cell 1", "Cell 2", "Cell 3"],
          ["Cell 4", "Cell 5", "Cell 6"],
        ]),
      ],
    });
    // Preserve normalization and selection behavior from the real table plugin.
    editor.registerExtension({
      key: "test-table-editing",
      prosemirrorPlugins: [tableEditing()],
    });
    editor.transact((tr) => {
      const cellPositions: number[] = [];
      tr.doc.descendants((node, pos) => {
        if (node.type.name === "tableCell") {
          cellPositions.push(pos);
        }
      });
      tr.setSelection(
        CellSelection.create(tr.doc, cellPositions[0], cellPositions.at(-1)!),
      );
    });

    expect(editor.exec(mergeCells)).toBe(true);

    const table = editor.document[0];
    if (table.type !== "table") {
      throw new Error("Expected a table block");
    }
    // The second row is fully covered by the merged cell's rowspan.
    expect(table.content.rows.map((row) => row.cells.length)).toEqual([1, 0]);
    expect(mapTableCell(table.content.rows[0].cells[0]).props).toMatchObject({
      colspan: 3,
      rowspan: 2,
    });
    expect(table.content.columnWidths).toHaveLength(3);
  });
});
