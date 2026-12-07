import { assert, describe, expect } from "vite-plus/test";
import { TableBlockSchema } from "../../../../blocks/block-table.js";
import { getNodeById } from "../../../nodeUtil.js";

const schema = TableBlockSchema.create();
const unchangedRow = {
  cells: [
    {
      type: "blockTableCell" as const,
      content: [{ id: "first", content: "First" }],
    },
  ],
};
const initialContent: (typeof schema.PartialBlock)[] = [
  {
    id: "table",
    type: "blockTable",
    props: { textColor: "blue" },
    content: {
      type: "blockTableContent",
      rows: [
        unchangedRow,
        {
          cells: [
            {
              type: "blockTableCell",
              content: [
                { id: "retained", content: "Old text" },
                { id: "removed" },
              ],
            },
          ],
        },
        { cells: [{ type: "blockTableCell", content: [] }] },
      ],
    },
    children: [{ id: "table-child", content: "Outside the cells" }],
  },
];

describe("updateBlock on block tables", () => {
  it("replaces all rows while keeping explicitly supplied block IDs", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({ schema, initialContent });
    const retained = {
      id: "retained",
      type: "heading",
      props: { level: 2 },
      content: [{ type: "text", text: "New text", styles: { bold: true } }],
    } satisfies typeof schema.PartialBlock;

    editor.transact((tr) => {
      const first = getNodeById("first", tr.doc);
      assert(first);
      const updated = editor.updateBlock("table", {
        content: {
          type: "blockTableContent",
          rows: [
            unchangedRow,
            { cells: [{ type: "blockTableCell", content: [retained] }] },
            { cells: [{ type: "blockTableCell", content: [] }] },
          ],
        },
      });

      expect(updated).toMatchObject({
        id: "table",
        props: { textColor: "blue" },
        children: [{ id: "table-child" }],
        content: {
          rows: [
            { cells: [{ content: [{ id: "first" }] }] },
            { cells: [{ content: [retained] }] },
            { cells: [{ content: [{ type: "paragraph", content: [] }] }] },
          ],
        },
      });
      // Even the unchanged first row is inside the coarse replacement range.
      expect(tr.mapping.mapResult(first.posBeforeNode + 1).deletedAcross).toBe(
        true,
      );
    });

    const table = editor.getBlock("table");
    assert(table?.type === "blockTable");
    const [emptyParagraph] = table.content.rows[2].cells[0].content;
    expect(emptyParagraph.id.length).toBeGreaterThan(0);
    expect(editor.getBlock(emptyParagraph.id)).toEqual(emptyParagraph);
    expect(editor.getBlock("retained")).toMatchObject(retained);
    expect(editor.getBlock("removed")).toBeUndefined();
  });

  it("keeps all cell content and IDs when content is omitted", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({ schema, initialContent });
    const before = editor.getBlock("table");
    assert(before?.type === "blockTable");

    editor.updateBlock("table", { props: { textColor: "red" } });

    expect(editor.getBlock("table")).toEqual({
      ...before,
      props: { ...before.props, textColor: "red" },
    });
  });
});
