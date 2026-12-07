import { NodeSelection } from "prosemirror-state";
import { CellSelection, TableMap } from "prosemirror-tables";
import { assert, expect } from "vite-plus/test";
import { blockTable, TableBlockSchema } from "../../../blocks/block-table.js";
import { defaultBlockSpecs } from "../../../blocks/defaultBlocks.js";

function dispatchClipboard(
  root: HTMLElement,
  type: "copy" | "paste",
  clipboardData: DataTransfer,
) {
  const event = new ClipboardEvent(type, {
    bubbles: true,
    cancelable: true,
  });
  // Firefox strips custom formats from constructed clipboard events.
  Object.defineProperty(event, "clipboardData", { value: clipboardData });
  root.dispatchEvent(event);
}

it("pastes simple table cells as paragraphs into a block-table-only editor", async ({
  setupEditor,
}) => {
  const { editor: source } = await setupEditor({
    mountType: "dom",
    trailingBlock: false,
    initialContent: [
      {
        type: "table",
        content: { type: "tableContent", rows: [{ cells: ["Simple cell"] }] },
      },
    ],
  });
  const { editor } = await setupEditor({
    mountType: "dom",
    schema: TableBlockSchema.create(),
  });

  source.transact((tr) => tr.setSelection(NodeSelection.create(tr.doc, 1)));
  const clipboardData = new DataTransfer();
  dispatchClipboard(source.domElement!, "copy", clipboardData);
  expect(clipboardData.getData("blocknote/html")).toContain(
    'data-content-type="table"',
  );
  dispatchClipboard(editor.domElement!, "paste", clipboardData);

  const pasted = editor.document.find((block) => block.type === "blockTable");
  assert(pasted);
  expect(pasted.content.rows[0].cells[0].content).toMatchObject([
    { type: "paragraph", content: [{ type: "text", text: "Simple cell" }] },
  ]);
});

it("recovers inline content when pasting a block table into a simple-table-only editor", async ({
  setupEditor,
}) => {
  const { editor: source } = await setupEditor({
    mountType: "dom",
    trailingBlock: false,
    schema: TableBlockSchema.create(),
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
                    { type: "heading", content: "Heading in cell" },
                    { type: "paragraph", content: "Paragraph in cell" },
                  ],
                },
                {
                  type: "blockTableCell",
                  content: [{ type: "paragraph", content: "Other cell" }],
                },
              ],
            },
          ],
        },
      },
    ],
  });
  const { editor } = await setupEditor({ mountType: "dom" });
  const { editor: mixed } = await setupEditor({
    mountType: "dom",
    schema: TableBlockSchema.create({
      blockSpecs: { ...defaultBlockSpecs, blockTable },
    }),
  });

  source.transact((tr) => tr.setSelection(NodeSelection.create(tr.doc, 1)));
  const clipboardData = new DataTransfer();
  dispatchClipboard(source.domElement!, "copy", clipboardData);
  expect(clipboardData.getData("blocknote/html")).toContain(
    'data-content-type="blockTable"',
  );
  dispatchClipboard(editor.domElement!, "paste", clipboardData);

  const pasted = editor.document.find((block) => block.type === "table");
  assert(pasted);
  const cell = pasted.content.rows[0].cells[0];
  assert(!Array.isArray(cell));
  const text = cell.content
    .map((inline) => (inline.type === "text" ? inline.text : ""))
    .join("");
  expect(text).toContain("Heading in cell");
  expect(text).toContain("Paragraph in cell");

  dispatchClipboard(mixed.domElement!, "paste", clipboardData);
  const preserved = mixed.document.find((block) => block.type === "blockTable");
  assert(preserved);
  expect(preserved.content.rows[0].cells[0].content).toMatchObject([
    { type: "heading", content: [{ type: "text", text: "Heading in cell" }] },
    {
      type: "paragraph",
      content: [{ type: "text", text: "Paragraph in cell" }],
    },
  ]);

  source.transact((tr) =>
    tr.setSelection(
      CellSelection.create(tr.doc, 4), // The first cell of the first block.
    ),
  );
  const cellClipboard = new DataTransfer();
  dispatchClipboard(source.domElement!, "copy", cellClipboard);
  expect(cellClipboard.getData("text/html")).toContain(
    '<table data-content-type="blockTable">',
  );
  expect(cellClipboard.getData("text/html")).toContain("Heading in cell");
  expect(cellClipboard.getData("text/html")).not.toContain("Other cell");
});

it.for(["rich-only", "mixed"] as const)(
  "pastes a partial rich rectangle with its blocks intact in a %s schema",
  async (destination, { setupEditor }) => {
    const { editor: source } = await setupEditor({
      mountType: "dom",
      schema: TableBlockSchema.create(),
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
                    content: [{ type: "heading", content: "Selected heading" }],
                  },
                  {
                    type: "blockTableCell",
                    content: [{ type: "paragraph", content: "Unselected" }],
                  },
                ],
              },
            ],
          },
        },
      ],
    });
    const { editor } =
      destination === "mixed"
        ? await setupEditor({
            mountType: "dom",
            schema: TableBlockSchema.create({
              blockSpecs: { ...defaultBlockSpecs, blockTable },
            }),
          })
        : await setupEditor({
            mountType: "dom",
            schema: TableBlockSchema.create(),
          });
    source.transact((tr) => tr.setSelection(CellSelection.create(tr.doc, 4)));
    const clipboard = new DataTransfer();
    dispatchClipboard(source.domElement!, "copy", clipboard);
    expect(clipboard.getData("blocknote/html")).toContain(
      'data-content-type="blockTable"',
    );
    clipboard.clearData("text/html");
    dispatchClipboard(editor.domElement!, "paste", clipboard);

    const pasted = editor.document.find((block) => block.type === "blockTable");
    assert(pasted?.type === "blockTable");
    expect(pasted.content.rows.map((row) => row.cells.length)).toEqual([1]);
    expect(pasted.content.rows[0].cells[0].content).toMatchObject([
      {
        type: "heading",
        content: [{ type: "text", text: "Selected heading" }],
      },
    ]);

    editor.updateBlock(pasted.id, {
      content: {
        type: "blockTableContent",
        rows: [{ cells: [richCell("Target")] }],
      },
    });
    editor.transact((tr) => {
      tr.doc.descendants((node, pos) => {
        if (node.type.name === "tableCell") {
          tr.setSelection(CellSelection.create(tr.doc, pos));
        }
      });
    });
    dispatchClipboard(editor.domElement!, "paste", clipboard);
    expect(editor.getBlock(pasted.id)?.content).toMatchObject({
      rows: [
        {
          cells: [
            {
              content: [
                { type: "heading", content: [{ text: "Selected heading" }] },
              ],
            },
          ],
        },
      ],
    });
  },
);

it("copies a clipped merged rich cell as a blank cell in both clipboard formats", async ({
  setupEditor,
}) => {
  const schema = TableBlockSchema.create({
    blockSpecs: { ...defaultBlockSpecs, blockTable },
  });
  const { editor: source } = await setupEditor({
    mountType: "dom",
    schema,
    initialContent: [
      {
        type: "blockTable",
        content: {
          type: "blockTableContent",
          rows: [
            { cells: [richCell("A1"), richCell("B1")] },
            { cells: [{ ...richCell("Clipped"), props: { colspan: 2 } }] },
            { cells: [richCell("A3"), richCell("B3")] },
          ],
        },
      },
    ],
  });
  source.transact((tr) => {
    const table = tr.doc.nodeAt(2)!;
    const { map } = TableMap.get(table);
    tr.setSelection(CellSelection.create(tr.doc, 3 + map[1], 3 + map[5]));
  });
  const clipboard = new DataTransfer();
  dispatchClipboard(source.domElement!, "copy", clipboard);

  for (const format of ["blocknote/html", "text/html"]) {
    const html = clipboard.getData(format);
    expect(html).toContain('data-content-type="blockTable"');
    expect(html).not.toContain("Clipped");
    const { editor } = await setupEditor({ mountType: "dom", schema });
    const paste = new DataTransfer();
    paste.setData(format, html);
    dispatchClipboard(editor.domElement!, "paste", paste);
    const pasted = editor.document.find((block) => block.type === "blockTable");
    assert(pasted);
    expect(
      pasted.content.rows.map((row) => row.cells.map((cell) => cell.content)),
    ).toMatchObject([
      [[{ type: "paragraph", content: [{ text: "B1" }] }]],
      [[{ type: "paragraph", content: [] }]],
      [[{ type: "paragraph", content: [{ text: "B3" }] }]],
    ]);
  }
});

function richCell(text: string) {
  return {
    type: "blockTableCell" as const,
    content: [{ type: "paragraph" as const, content: text }],
  };
}

it("retains cell-level bold on text when pasting spreadsheet HTML into a rich-only schema", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    schema: TableBlockSchema.create(),
  });
  const clipboard = new DataTransfer();
  clipboard.setData(
    "text/html",
    `<table><tr><td style="font-weight:bold">Total</td></tr></table>`,
  );
  dispatchClipboard(editor.domElement!, "paste", clipboard);

  const pasted = editor.document.find((block) => block.type === "blockTable");
  assert(pasted);
  expect(pasted.content.rows[0].cells[0].content).toMatchObject([
    {
      type: "paragraph",
      content: [{ type: "text", text: "Total", styles: { bold: true } }],
    },
  ]);
});
