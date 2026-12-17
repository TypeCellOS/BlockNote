import { NodeSelection, TextSelection } from "prosemirror-state";
import { CellSelection, TableMap } from "prosemirror-tables";
import { assert, expect } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { getNodeById } from "../../../api/nodeUtil.js";
import { blockTable, TableBlockSchema } from "../../../blocks/block-table.js";
import { defaultBlockSpecs } from "../../../blocks/defaultBlocks.js";
import { markBlockNoteClipboardHTML } from "../clipboardHTML.js";

const mixedSchema = TableBlockSchema.create({
  blockSpecs: { ...defaultBlockSpecs, blockTable },
});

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
});

it("preserves rich cell boundaries at a simple cell caret", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    schema: mixedSchema,
    initialContent: [
      {
        type: "blockTable",
        content: {
          type: "blockTableContent",
          rows: [
            { cells: [richCell("A"), richCell("B")] },
            { cells: [richCell("C"), richCell("D")] },
          ],
        },
      },
      {
        id: "target",
        type: "table",
        content: { type: "tableContent", rows: [{ cells: ["", ""] }] },
      },
    ],
  });
  editor.transact((tr) => {
    const { map } = TableMap.get(tr.doc.nodeAt(2)!);
    tr.setSelection(CellSelection.create(tr.doc, 3 + map[0], 3 + map[1]));
  });
  const clipboard = new DataTransfer();
  dispatchClipboard(editor.domElement!, "copy", clipboard);
  editor.setTextCursorPosition("target");
  dispatchClipboard(editor.domElement!, "paste", clipboard);
  expect(editor.getBlock("target")?.content).toMatchObject({
    rows: [
      { cells: [{ content: [{ text: "A" }] }, { content: [{ text: "B" }] }] },
    ],
  });
});

it.for(["rich-only", "mixed", "smaller selection"] as const)(
  "pastes a partial rich rectangle into a %s destination",
  async (destination, { setupEditor }) => {
    const pasteIntoSelection = destination === "smaller selection";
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
                  richCell("Second"),
                ],
              },
              { cells: [{ ...richCell("Cropped"), props: { colspan: 2 } }] },
              { cells: [richCell("Unselected"), richCell("Also unselected")] },
            ],
          },
        },
      ],
    });
    const targetTable = {
      id: "target",
      type: "blockTable" as const,
      content: {
        type: "blockTableContent" as const,
        rows: [
          { cells: [richCell("Target A"), richCell("Target B")] },
          { cells: [{ ...richCell("Untouched"), props: { colspan: 2 } }] },
        ],
      },
    };
    const { editor } =
      destination === "rich-only"
        ? await setupEditor({
            mountType: "dom",
            schema: TableBlockSchema.create(),
          })
        : await setupEditor({
            mountType: "dom",
            schema: TableBlockSchema.create({
              blockSpecs: { ...defaultBlockSpecs, blockTable },
            }),
            initialContent: pasteIntoSelection ? [targetTable] : undefined,
          });
    const target = editor.getBlock("target");
    if (pasteIntoSelection) {
      editor.transact((tr) => {
        const table = getNodeById("target", tr.doc)!;
        const { map } = TableMap.get(table.node.child(0));
        const start = table.posBeforeNode + 2;
        tr.setSelection(
          CellSelection.create(tr.doc, start + map[0], start + map[1]),
        );
      });
    }
    source.transact((tr) => {
      const { map } = TableMap.get(tr.doc.nodeAt(2)!);
      tr.setSelection(CellSelection.create(tr.doc, 3 + map[0], 3 + map[3]));
    });
    const clipboard = new DataTransfer();
    dispatchClipboard(source.domElement!, "copy", clipboard);
    expect(clipboard.getData("blocknote/html")).toContain(
      'data-content-type="blockTable"',
    );
    const external = clipboard.getData("text/html");
    expect(external).toContain('<table data-content-type="blockTable">');
    expect(external).toContain("Selected heading");
    expect(external).not.toContain("Unselected");
    clipboard.clearData("text/html");
    dispatchClipboard(editor.domElement!, "paste", clipboard);

    const pasted = pasteIntoSelection
      ? editor.getBlock("target")
      : editor.document.find((block) => block.type === "blockTable");
    assert(pasted?.type === "blockTable");
    const [heading, second] = pasted.content.rows[0].cells;
    expect(pasted.content.rows.map((row) => row.cells.length)).toEqual([2, 1]);
    expect(heading.content).toMatchObject([
      { type: "heading", content: [{ text: "Selected heading" }] },
    ]);
    expect(second.content).toMatchObject([
      { type: "paragraph", content: [{ text: "Second" }] },
    ]);
    if (pasteIntoSelection) {
      assert(target?.type === "blockTable");
      expect(pasted.content.rows[1]).toEqual(target.content.rows[1]);
    } else {
      expect(pasted.content.rows[1].cells[0]).toMatchObject({
        props: { colspan: 2 },
        content: [{ content: [{ text: "Cropped" }] }],
      });
    }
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

it.for(["plain text", "HTML at caret", "HTML over cells"] as const)(
  "pastes %s into a rich cell in a mixed schema",
  async (source, { setupEditor }) => {
    const plain = source === "plain text";
    const { editor } = await setupEditor({
      mountType: "dom",
      schema: mixedSchema,
      initialContent: [
        {
          id: "destination",
          type: "blockTable",
          content: {
            type: "blockTableContent",
            rows: [{ cells: [richCell("First"), richCell("Second")] }],
          },
        },
      ],
    });

    editor.transact((tr) => {
      const { map } = TableMap.get(tr.doc.nodeAt(2)!);
      const first = 3 + map[0];
      tr.setSelection(
        source === "HTML at caret"
          ? TextSelection.near(tr.doc.resolve(first + 1))
          : CellSelection.create(tr.doc, first, plain ? first : 3 + map[1]),
      );
    });
    const clipboard = new DataTransfer();
    clipboard.setData(
      plain ? "text/plain" : "text/html",
      plain
        ? "Pasted"
        : "<table><tr><td><strong>Pasted</strong></td><td>Other value</td></tr></table>",
    );
    dispatchClipboard(editor.domElement!, "paste", clipboard);

    const table = editor.getBlock("destination");
    assert(table?.type === "blockTable");
    const expected = [
      { text: "Pasted", styles: plain ? {} : { bold: true } },
      { text: plain ? "Second" : "Other value" },
    ];
    expect(
      table.content.rows[0].cells.map((cell) => cell.content),
    ).toMatchObject(
      expected.map((text) => [
        {
          type: "paragraph",
          content: [{ type: "text", ...text }],
        },
      ]),
    );
  },
);

it.for(["paragraphs", "nested bullets"] as const)(
  "copies text selected with the keyboard across %s in one rich cell",
  async (kind, { setupEditor, onTestFinished }) => {
    const nested = kind === "nested bullets";
    const type = nested ? "bulletListItem" : "paragraph";
    const selectedBlocks = [
      { type, content: "xFirst" },
      { type, content: "Second" },
    ] satisfies (typeof mixedSchema.PartialBlock)[];
    const { editor } = await setupEditor({
      schema: mixedSchema,
      mountType: "dom",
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
                    content: nested
                      ? [{ content: "List parent", children: selectedBlocks }]
                      : selectedBlocks,
                  },
                ],
              },
            ],
          },
        },
      ],
    });
    const mac = navigator.platform.includes("Mac");
    await userEvent.click(page.getByText("xFirst", { exact: true }), {
      position: { x: 1, y: 8 },
    });
    await userEvent.keyboard("{ArrowRight}{Shift>}{ArrowDown}{/Shift}");
    await userEvent.keyboard(
      mac
        ? "{Meta>}{Shift>}{ArrowRight}{/Shift}{/Meta}"
        : "{Shift>}{End}{/Shift}",
    );
    expect(document.getSelection()?.toString().replace(/\s+/g, " ")).toBe(
      "First Second",
    );

    const events = new AbortController();
    onTestFinished(() => events.abort());
    let copied: { trusted: boolean; html?: string; text?: string } | undefined;
    editor.domElement!.addEventListener(
      "copy",
      (event) => {
        copied = {
          trusted: event.isTrusted,
          html: event.clipboardData?.getData("text/html"),
          text: event.clipboardData?.getData("text/plain").trim(),
        };
      },
      { once: true, signal: events.signal },
    );
    await userEvent.keyboard(mac ? "{Meta>}c{/Meta}" : "{Control>}c{/Control}");

    await expect
      .poll(() => copied)
      .toEqual({
        trusted: true,
        html: markBlockNoteClipboardHTML(
          nested
            ? '<ul><li><p class="bn-inline-content">First</p></li><li><p class="bn-inline-content">Second</p></li></ul>'
            : "<p>First</p><p>Second</p>",
        ),
        text: nested ? "* First\n* Second" : "First\n\nSecond",
      });
  },
);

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
