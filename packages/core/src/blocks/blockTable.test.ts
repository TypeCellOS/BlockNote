import { assert, describe, expect, expectTypeOf } from "vite-plus/test";
import type {} from "../../../../tests/vitestSetup.node-fixtures.js";
import { blockTable, TableBlockSchema } from "./block-table.js";
import { defaultInlineContentSpecs } from "./index.js";
import {
  type BlockConfig,
  blockEdgePos,
  BlockNoteSchema,
  createBlockSpec,
  createInlineContentSpec,
  createStyleSpec,
  defaultBlockSpecs,
  getBlockInfoFromNode,
  type DefaultInlineContentSchema,
  type DefaultStyleSchema,
  type InlineContent,
  type PartialInlineContent,
  type PartialTableContent,
  type TableContent,
} from "../index.js";

describe("block table registration and headless JSON", () => {
  it("keeps the ordinary root defaults and simple-table types", async ({
    setupEditor,
  }) => {
    const schema = BlockNoteSchema.create();
    const { editor } = await setupEditor();

    expect(defaultBlockSpecs).toHaveProperty("table");
    expect(defaultBlockSpecs).not.toHaveProperty("blockTable");
    expect(schema.blockSchema).toHaveProperty("table");
    expect(schema.blockSchema).not.toHaveProperty("blockTable");
    expect(editor.pmSchema.nodes).toHaveProperty("table");
    expect(editor.pmSchema.nodes).not.toHaveProperty("blockTable");
    expectTypeOf<BlockConfig["content"]>().toEqualTypeOf<
      "inline" | "none" | "table" | "plain"
    >();

    type SimpleTable = Extract<typeof schema.Block, { type: "table" }>;
    type PartialSimpleTable = Extract<
      typeof schema.PartialBlock,
      { type?: "table" }
    >;
    expectTypeOf<SimpleTable["content"]>().toEqualTypeOf<
      TableContent<DefaultInlineContentSchema, DefaultStyleSchema>
    >();
    expectTypeOf<PartialSimpleTable["content"]>().toEqualTypeOf<
      | PartialTableContent<DefaultInlineContentSchema, DefaultStyleSchema>
      | undefined
    >();
    type Cell = SimpleTable["content"]["rows"][number]["cells"][number];
    type PartialCell = NonNullable<
      PartialSimpleTable["content"]
    >["rows"][number]["cells"][number];
    expectTypeOf<
      Extract<Cell, { type: "tableCell" }>["content"]
    >().toEqualTypeOf<
      InlineContent<DefaultInlineContentSchema, DefaultStyleSchema>[]
    >();
    expectTypeOf<
      Extract<PartialCell, { type: "tableCell" }>["content"]
    >().toEqualTypeOf<
      | PartialInlineContent<DefaultInlineContentSchema, DefaultStyleSchema>
      | undefined
    >();
  });

  it("replaces only the simple table in the alternate defaults", () => {
    const schema = TableBlockSchema.create();
    expect(Object.keys(schema.blockSchema).sort()).toEqual(
      Object.keys({ ...defaultBlockSpecs, blockTable })
        .filter((name) => name !== "table")
        .sort(),
    );
  });

  it("round-trips an empty cell with a real paragraph ID", async ({
    setupEditor,
  }) => {
    const schema = TableBlockSchema.create();
    const { editor } = await setupEditor({
      schema,
      initialContent: [
        {
          id: "table",
          type: "blockTable",
          content: {
            type: "blockTableContent",
            rows: [
              {
                cells: [
                  {
                    type: "blockTableCell",
                    content: [{ id: "text", type: "paragraph", content: "Hi" }],
                  },
                  { type: "blockTableCell", content: [] },
                ],
              },
            ],
          },
        },
      ],
    });

    const document = editor.document;
    const [table] = document;
    assert(table.type === "blockTable");
    expect(table.id).toBe("table");
    const cells = table.content.rows[0].cells;
    const id = cells[1].content[0].id;
    expect(id).toEqual(expect.any(String));
    expect(["", "table", "text"]).not.toContain(id);
    expect(cells).toMatchObject([
      { content: [{ id: "text", content: [{ type: "text", text: "Hi" }] }] },
      { content: [{ id, type: "paragraph", content: [] }] },
    ]);
    // getBlock looks up the ID in the live document, independently of JSON conversion.
    expect(editor.getBlock(id)).toMatchObject({ id, type: "paragraph" });

    const { editor: recreated } = await setupEditor({
      schema,
      initialContent: document,
    });
    expect(recreated.getBlock(id)).toMatchObject({ id, type: "paragraph" });
    expect(recreated.document).toEqual(document);
  });

  it("distinguishes both table families and preserves ordinary table children", async ({
    setupEditor,
  }) => {
    const schema = BlockNoteSchema.create({
      blockSpecs: { ...defaultBlockSpecs, blockTable },
    });
    const { editor } = await setupEditor({
      schema,
      initialContent: [
        {
          type: "table",
          content: { type: "tableContent", rows: [{ cells: ["Inline"] }] },
        },
        {
          type: "blockTable",
          content: {
            type: "blockTableContent",
            columnWidths: [96, 120],
            headerRows: 1,
            rows: [
              {
                cells: [
                  {
                    type: "blockTableCell",
                    props: {
                      colspan: 2,
                      backgroundColor: "yellow",
                      textColor: "blue",
                      textAlignment: "center",
                    },
                  },
                ],
              },
            ],
          },
          children: [{ id: "ordinary-child", type: "paragraph" }],
        },
      ],
    });

    const [simple, blocks] = editor.document;
    assert(simple.type === "table");
    assert(blocks.type === "blockTable");
    expect(schema.blockSchema.table.content).toBe("table");
    expect(schema.blockSchema.blockTable.content).toBe("table");
    editor.transact(({ doc }) => {
      const group = doc.child(0);
      const simpleNode = group.child(0);
      const simpleInfo = getBlockInfoFromNode(simpleNode, 1);
      const blockInfo = getBlockInfoFromNode(
        group.child(1),
        1 + simpleNode.nodeSize,
      );
      expect(simpleInfo.contentKind).toBe("table");
      expect(blockInfo.contentKind).toBe("table");
      const simpleStart = blockEdgePos(simpleInfo, "start");
      assert(simpleStart !== null);
      expect(doc.resolve(simpleStart).parent.type.name).toBe("tableParagraph");
      expect(blockEdgePos(blockInfo, "start")).toBeNull();
      expect(blockEdgePos(blockInfo, "end")).toBeNull();
    });
    const [cell] = blocks.content.rows[0].cells;
    expect({
      simpleContentType: simple.content.type,
      simpleCells: simple.content.rows[0].cells,
      blockContentType: blocks.content.type,
      columnWidths: blocks.content.columnWidths,
      headerRows: blocks.content.headerRows,
      blockCell: {
        type: cell.type,
        props: cell.props,
        content: cell.content.map(({ type, content }) => ({ type, content })),
      },
      children: blocks.children.map(({ id, type }) => ({ id, type })),
    }).toMatchInlineSnapshot(`
      {
        "blockCell": {
          "content": [
            {
              "content": [],
              "type": "paragraph",
            },
          ],
          "props": {
            "backgroundColor": "yellow",
            "colspan": 2,
            "rowspan": 1,
            "textAlignment": "center",
            "textColor": "blue",
          },
          "type": "blockTableCell",
        },
        "blockContentType": "blockTableContent",
        "children": [
          {
            "id": "ordinary-child",
            "type": "paragraph",
          },
        ],
        "columnWidths": [
          96,
          120,
        ],
        "headerRows": 1,
        "simpleCells": [
          {
            "content": [
              {
                "styles": {},
                "text": "Inline",
                "type": "text",
              },
            ],
            "props": {
              "backgroundColor": "default",
              "colspan": 1,
              "rowspan": 1,
              "textAlignment": "left",
              "textColor": "default",
            },
            "type": "tableCell",
          },
        ],
        "simpleContentType": "tableContent",
      }
    `);
  });

  it("round-trips logical header columns across a colspan", async ({
    setupEditor,
  }) => {
    const schema = TableBlockSchema.create();
    const cell = { type: "blockTableCell" } as const;
    const { editor } = await setupEditor({
      schema,
      initialContent: [
        {
          type: "blockTable",
          content: {
            type: "blockTableContent",
            headerCols: 2,
            columnWidths: [96, 120, 144],
            rows: [
              { cells: [{ ...cell, props: { colspan: 2 } }, cell] },
              { cells: [cell, cell, cell] },
            ],
          },
        },
      ],
    });
    const initialContent = editor.document;
    const [table] = initialContent;
    assert(table.type === "blockTable");
    expect(table.content.headerCols).toBe(2);
    expect(table.content.columnWidths).toEqual([96, 120, 144]);
    const { editor: recreated } = await setupEditor({ schema, initialContent });
    expect(recreated.document).toEqual(initialContent);
  });

  it("uses compatible custom paragraph defaults and infers recursive cell blocks, inline content and styles", async ({
    setupEditor,
  }) => {
    const paragraph = createBlockSpec(
      {
        type: "paragraph",
        propSchema: { customLabel: { default: "Custom paragraph" } },
        content: "inline",
      },
      { render: () => ({ dom: document.createElement("p") }) },
    )();
    const badge = createBlockSpec(
      { type: "badge", propSchema: { count: { default: 1 } }, content: "none" },
      { render: () => ({ dom: document.createElement("div") }) },
    )();
    const mention = createInlineContentSpec(
      {
        type: "mention",
        propSchema: { name: { default: "" } },
        content: "styled",
      },
      { render: () => ({ dom: document.createElement("span") }) },
    );
    const tone = createStyleSpec(
      { type: "tone", propSchema: "string" },
      { render: () => ({ dom: document.createElement("span") }) },
    );
    const schema = TableBlockSchema.create({
      blockSpecs: { paragraph, blockTable, badge },
      inlineContentSpecs: { ...defaultInlineContentSpecs, mention },
      styleSpecs: { tone },
    });
    const { editor } = await setupEditor({
      schema,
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
                    content: [
                      {
                        type: "paragraph",
                        content: [
                          {
                            type: "mention",
                            props: { name: "Ada" },
                            content: [
                              {
                                type: "text",
                                text: "Ada",
                                styles: { tone: "warm" },
                              },
                            ],
                          },
                        ],
                        children: [{ type: "badge", props: { count: 2 } }],
                      },
                    ],
                  },
                  { type: "blockTableCell" },
                ],
              },
            ],
          },
        },
      ],
    });
    const [table] = editor.document;
    assert(table.type === "blockTable");
    const [filled, empty] = table.content.rows[0].cells;
    const [cellParagraph] = filled.content;
    assert(cellParagraph.type === "paragraph");
    const [cellMention] = cellParagraph.content;
    assert(cellMention.type === "mention");
    expect(cellMention).toMatchObject({
      props: { name: "Ada" },
      content: [{ type: "text", text: "Ada", styles: { tone: "warm" } }],
    });
    expect(cellParagraph.children).toMatchObject([
      { type: "badge", props: { count: 2 } },
    ]);
    expect(empty.content).toMatchObject([
      {
        type: "paragraph",
        props: { customLabel: "Custom paragraph" },
        content: [],
      },
    ]);

    type PartialTable = Extract<
      typeof schema.PartialBlock,
      { type?: "blockTable" }
    >;
    type PartialCell = NonNullable<
      PartialTable["content"]
    >["rows"][number]["cells"][number];
    expectTypeOf<NonNullable<PartialCell["content"]>[number]>().toEqualTypeOf<
      typeof schema.PartialBlock
    >();
    expectTypeOf<(typeof filled.content)[number]>().toEqualTypeOf<
      typeof schema.Block
    >();
    expectTypeOf(cellMention.props.name).toEqualTypeOf<string>();
    expectTypeOf(cellMention.content[0].styles).toEqualTypeOf<{
      tone?: string;
    }>();
  });
});
