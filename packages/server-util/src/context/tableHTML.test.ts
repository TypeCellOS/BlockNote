import { BlockNoteSchema } from "@blocknote/core";
import { blockTable } from "@blocknote/core/blocks/block-table";
import { assert, describe, expect, it } from "vite-plus/test";
import { useServerDOM } from "../../testServerDOM.js";
import { ServerBlockNoteEditor } from "./ServerBlockNoteEditor.js";

describe("table HTML conversion without a mounted editor", () => {
  useServerDOM();
  const mixed = ServerBlockNoteEditor.create({
    schema: BlockNoteSchema.create().extend({ blockSpecs: { blockTable } }),
  });
  const simple = ServerBlockNoteEditor.create();
  const rich = ServerBlockNoteEditor.create({
    schema: BlockNoteSchema.create()
      .except({ blockSpecs: ["table"] })
      .extend({ blockSpecs: { blockTable } }),
  });

  const simpleHTML = `<table><tr><td><strong>Simple</strong></td></tr></table>`;
  const html = `${simpleHTML}
    <table data-content-type="blockTable">
      <tr><th colspan="2"><h2>Heading</h2><p><em>Body</em></p><p></p><img src="photo.png"></th></tr>
      <tr><td rowspan="2">Left</td><td></td></tr>
      <tr><td>Bottom</td></tr>
    </table>
  `;
  const simpleText = [{ type: "text", text: "Simple", styles: { bold: true } }];
  const richBlocks = [
    { type: "heading", props: { level: 2 } },
    {
      type: "paragraph",
      content: [{ type: "text", text: "Body", styles: { italic: true } }],
    },
    { type: "paragraph", content: [] },
    { type: "image", props: { url: "photo.png" } },
  ];

  it.each(["blocksToFullHTML", "blocksToHTMLLossy"] as const)(
    "round-trips both families through %s",
    async (exportHTML) => {
      const imported = await mixed.tryParseHTMLToBlocks(
        html.replace("<p></p>", "<p>\uFFFC</p>"),
      );
      expect(imported.map((block) => block.type)).toEqual([
        "table",
        "blockTable",
      ]);
      const exported = await mixed[exportHTML](imported);
      expect(exported).toContain('data-content-type="table"');
      expect(exported).toContain('data-content-type="blockTable"');
      const [simpleTable, richTable] =
        await mixed.tryParseHTMLToBlocks(exported);
      expect(simpleTable.type).toBe("table");
      expect(simpleTable.content).toEqual(imported[0].content);
      expect(richTable).toMatchObject({
        type: "blockTable",
        content: {
          type: "blockTableContent",
          headerRows: 1,
          rows: [
            { cells: [{ props: { colspan: 2 }, content: richBlocks }] },
            {
              cells: [
                { props: { rowspan: 2 } },
                { content: [{ type: "paragraph", content: [] }] },
              ],
            },
            { cells: [{}] },
          ],
        },
      });
    },
  );

  it("uses the only installed family, preserving inline content and spans", async () => {
    const [simpleTable, richTable] = await mixed.tryParseHTMLToBlocks(html);
    const [convertedRich, unmarkedRich] = await rich.tryParseHTMLToBlocks(
      `${await mixed.blocksToFullHTML([simpleTable])}${simpleHTML}`,
    );
    for (const table of [convertedRich, unmarkedRich]) {
      expect(table).toMatchObject({
        type: "blockTable",
        content: {
          rows: [
            {
              cells: [
                { content: [{ type: "paragraph", content: simpleText }] },
              ],
            },
          ],
        },
      });
    }

    const [convertedSimple] = await simple.tryParseHTMLToBlocks(
      await mixed.blocksToFullHTML([richTable]),
    );
    expect(convertedSimple).toMatchObject({
      type: "table",
      content: {
        rows: [
          {
            cells: [
              {
                props: { colspan: 2 },
                content: [
                  { type: "text", text: "Heading", styles: {} },
                  { type: "text", text: "Body", styles: { italic: true } },
                ],
              },
            ],
          },
          { cells: [{ props: { rowspan: 2 } }, {}] },
          { cells: [{}] },
        ],
      },
    });
  });

  const image = `<img src="https://example.com/a.png" alt="Alt">`;
  const imageBlock = {
    type: "image",
    props: { url: "https://example.com/a.png" },
  };

  it.each([
    ["alone", image, [imageBlock]],
    [
      "in a paragraph",
      `<p>Before ${image} after</p>`,
      [
        { type: "paragraph", content: [{ text: "Before" }] },
        imageBlock,
        { type: "paragraph", content: [{ text: "after" }] },
      ],
    ],
    [
      "in a figure",
      `<figure>${image}<figcaption>Caption</figcaption></figure>`,
      [{ type: "image", props: { ...imageBlock.props, caption: "Caption" } }],
    ],
  ])(
    "keeps an image %s in the cell of a block table",
    async (_name, cell, blocks) => {
      expect(
        await rich.tryParseHTMLToBlocks(
          `<table><tr><th>${cell}</th><td>${cell}</td></tr></table>`,
        ),
      ).toMatchObject([
        {
          type: "blockTable",
          content: {
            rows: [{ cells: [{ content: blocks }, { content: blocks }] }],
          },
        },
      ]);
    },
  );

  it("replaces an image with a link when the table parses as a simple table", async () => {
    expect(
      await mixed.tryParseHTMLToBlocks(
        `<table><tr><td>${image}</td></tr></table>`,
      ),
    ).toMatchObject([
      {
        type: "table",
        content: {
          rows: [
            {
              cells: [
                {
                  content: [
                    {
                      type: "link",
                      href: "https://example.com/a.png",
                      content: [{ text: "Alt" }],
                    },
                  ],
                },
              ],
            },
          ],
        },
      },
    ]);
  });

  it.each([
    ['<div data-content-type="blockTable"><table>', "</table></div>"],
    ['<table data-content-type="blockTable">', "</table>"],
  ])(
    "chooses each nested table's family independently under %s",
    async (start, end) => {
      const [table] = await mixed.tryParseHTMLToBlocks(`
      ${start}
        <tr><td>${simpleHTML}
          <table data-content-type="blockTable"><tr><td><h2>Nested</h2></td></tr></table>
        </td></tr>
      ${end}
    `);
      for (const html of [
        await mixed.blocksToFullHTML([table]),
        await mixed.blocksToHTMLLossy([table]),
      ]) {
        expect(await mixed.tryParseHTMLToBlocks(html)).toMatchObject([
          {
            type: "blockTable",
            content: {
              rows: [
                {
                  cells: [
                    { content: [{ type: "table" }, { type: "blockTable" }] },
                  ],
                },
              ],
            },
          },
        ]);
      }
    },
  );

  it("repairs a malformed grid inside a valid block table", async () => {
    const [table] = await mixed.tryParseHTMLToBlocks(`
      <table data-content-type="blockTable"><tr><td>
        <p>Before</p>
        <table data-content-type="blockTable">
          <tr><td>A</td><td>B</td></tr>
          <tr><td>C</td></tr>
        </table>
        <p>After</p>
      </td></tr></table>
    `);
    assert(table.type === "blockTable");
    const [before, nested, after] = table.content.rows[0].cells[0].content;
    expect([before, after]).toMatchObject([
      { type: "paragraph", content: [{ text: "Before" }] },
      { type: "paragraph", content: [{ text: "After" }] },
    ]);
    assert(nested.type === "blockTable");
    expect(nested.content.rows).toMatchObject([
      {
        cells: [
          { content: [{ content: [{ text: "A" }] }] },
          { content: [{ content: [{ text: "B" }] }] },
        ],
      },
      {
        cells: [
          { content: [{ content: [{ text: "C" }] }] },
          { content: [{ type: "paragraph", content: [] }] },
        ],
      },
    ]);
  });
});
