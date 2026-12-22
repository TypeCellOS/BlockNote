import { assert, describe, expect } from "vite-plus/test";
import { blockTable } from "../../../../blocks/block-table.js";
import { BlockNoteSchema } from "../../../../blocks/BlockNoteSchema.js";
import { getNodeById } from "../../../nodeUtil.js";

const schema = BlockNoteSchema.create()
  .except({ blockSpecs: ["table"] })
  .extend({ blockSpecs: { blockTable } });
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

describe("updateBlock across table families", () => {
  const mixed = BlockNoteSchema.create().extend({ blockSpecs: { blockTable } });
  const simple = {
    type: "table",
    content: { type: "tableContent", rows: [{ cells: ["Simple"] }] },
  } as const satisfies typeof mixed.PartialBlock;
  const rich = {
    type: "blockTable",
    content: { type: "blockTableContent", rows: [unchangedRow] },
  } as const satisfies typeof mixed.PartialBlock;

  it.for([
    [simple, rich],
    [rich, simple],
  ] as const)(
    "validates the cell content when changing $0.type to $1.type",
    async ([from, to], { setupEditor }) => {
      const { editor } = await setupEditor({
        schema: mixed,
        initialContent: [{ id: "table", ...from }],
      });
      const before = editor.document;

      editor.transact(() => {
        for (const invalid of [{ type: to.type }, { content: to.content }]) {
          expect(() =>
            editor.updateBlock("table", {
              ...invalid,
              children: [{ content: "Must not be inserted" }],
            }),
          ).toThrow(/requires .*Content/);
          expect(editor.document).toEqual(before);
        }
      });
      expect(editor.document).toEqual(before);

      const updated = editor.updateBlock("table", to);
      const actual = editor.getBlock("table");
      expect(actual).toEqual(updated);
      expect(updated).toMatchObject({
        type: to.type,
        content: { type: to.content.type },
      });
      assert(actual?.type === "table" || actual?.type === "blockTable");
      const cell = actual.content.rows[0].cells[0];
      expect(cell).toMatchObject(
        to.type === "table"
          ? { content: [{ text: "Simple" }] }
          : { content: [{ id: "first", content: [{ text: "First" }] }] },
      );
    },
  );
});
