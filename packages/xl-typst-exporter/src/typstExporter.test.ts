import {
  BlockNoteSchema,
  createPageBreakBlockSpec,
  defaultBlockSpecs,
} from "@blocknote/core";
import { blockTable } from "@blocknote/core/blocks/block-table";
import { ColumnBlock, ColumnListBlock } from "@blocknote/xl-multi-column";
import { testDocument } from "../../../tests/src/fixtures/exporters/testDocument.js";
import { describe, expect } from "vite-plus/test";
import { typstDefaultSchemaMappings } from "./defaultSchema/index.js";
import { TypstExporter } from "./typstExporter.js";

const schema = BlockNoteSchema.create({
  blockSpecs: {
    ...defaultBlockSpecs,
    pageBreak: createPageBreakBlockSpec(),
  },
});

it("pads short rich rows and preserves literal cell colors", async ({
  setupEditor,
}) => {
  const schema = BlockNoteSchema.create().extend({
    blockSpecs: { blockTable },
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
                  props: { textColor: "#123456", backgroundColor: "#aabbcc" },
                  content: [{ type: "paragraph", content: "First" }],
                },
              ],
            },
            {
              cells: [
                {
                  type: "blockTableCell",
                  content: [{ type: "paragraph", content: "Second" }],
                },
                { type: "blockTableCell" },
              ],
            },
          ],
        },
      },
    ],
  });
  const typ = await new TypstExporter(
    schema,
    typstDefaultSchemaMappings,
  ).toTypst(editor.document);
  expect(typ).toMatch(/First[^\n]*, \[\],\n[^\n]*Second/);
  expect(typ).toContain('fill: rgb("#aabbcc")');
  expect(typ).toContain('#text(fill: rgb("#123456"))');
});

// Schema including the multi-column blocks, matching the shared testDocument.
const fullSchema = BlockNoteSchema.create({
  blockSpecs: {
    ...defaultBlockSpecs,
    pageBreak: createPageBreakBlockSpec(),
    column: ColumnBlock,
    columnList: ColumnListBlock,
  },
});

describe("TypstExporter", () => {
  it("exports a real BlockNote document to Typst", async ({
    testResolveFileUrl,
  }) => {
    // fullSchema (incl. multi-column) matches the shared testDocument. The
    // document's images resolve through the network-free test resolver, like
    // the other exporters' tests. emojiFontFamily matches the example +
    // pdfua.test, so the snapshot exercises the explicit emoji-font fallback
    // (needed for ZWJ emoji).
    const exporter = new TypstExporter(fullSchema, typstDefaultSchemaMappings, {
      emojiFontFamily: "Noto Color Emoji",
      resolveFileUrl: testResolveFileUrl,
    });

    const typ = await exporter.toTypst(testDocument, {
      title: "BlockNote Export",
      lang: "en",
      author: "BlockNote",
    });

    // Emoji font is listed as an explicit fallback after the body font.
    expect(typ).toContain(
      '#set text(font: ("Inter 18pt", "Noto Color Emoji"), size: 12pt, lang: "en")',
    );

    // Round-trips into the expected (tag-bearing) Typst constructs.
    expect(typ).toContain("#set document(title:");
    expect(typ).toContain("#heading(level:");
    expect(typ).toContain("#list(");
    expect(typ).toContain("#enum(");
    expect(typ).toContain("#table(");
    expect(typ).toContain("#figure(");
    expect(typ).toContain("alt:");
    expect(typ).toContain("#raw(");
    expect(typ).toContain("link(");

    // This `.typ` snapshot is the markup that pdfua.test.ts compiles and checks
    // for PDF/UA-1 conformance.
    await expect(typ).toMatchFileSnapshot("__snapshots__/testDocument.typ");
  });

  it("fabricates no document metadata when none is given", async ({
    partialBlocksToBlocksForTesting,
  }) => {
    const exporter = new TypstExporter(schema, typstDefaultSchemaMappings);

    const typ = await exporter.toTypst(
      partialBlocksToBlocksForTesting(schema, [
        { type: "paragraph", content: "x" },
      ]),
    );

    // No invented title/author/language - PDF/UA metadata requirements are
    // enforced (and reported) by the PDF exporter's conformance gating, not
    // papered over with defaults.
    expect(typ).not.toContain("#set document(");
    expect(typ).not.toContain("lang:");
    expect(typ).toContain('#set text(font: "Inter 18pt", size: 12pt)');
    expect(typ).toContain(
      '#show raw: set text(font: "Geist Mono", ligatures: false)',
    );
  });

  it("propagates font (constructor) and document (export) options into the preamble", async ({
    partialBlocksToBlocksForTesting,
  }) => {
    // Font/theme config -> constructor; document metadata -> export call.
    const exporter = new TypstExporter(schema, typstDefaultSchemaMappings, {
      fontFamily: "Times New Roman",
      monoFontFamily: "Courier New",
      fontSize: 14,
    });

    const typ = await exporter.toTypst(
      partialBlocksToBlocksForTesting(schema, [
        { type: "paragraph", content: "x" },
      ]),
      {
        title: "My Report",
        author: "Jane Doe",
        lang: "fr",
        paper: "us-letter",
        margin: "2cm",
      },
    );

    expect(typ).toContain(
      '#set document(title: "My Report", author: "Jane Doe")',
    );
    expect(typ).toContain(
      '#set text(font: "Times New Roman", size: 14pt, lang: "fr")',
    );
    expect(typ).toContain(
      '#show raw: set text(font: "Courier New", ligatures: false)',
    );
    expect(typ).toContain('#set page(paper: "us-letter", margin: 2cm)');
  });

  it("escapes Typst-significant characters in text content", async ({
    partialBlocksToBlocksForTesting,
  }) => {
    const exporter = new TypstExporter(schema, typstDefaultSchemaMappings);

    const typ = await exporter.toTypst(
      partialBlocksToBlocksForTesting(schema, [
        { type: "paragraph", content: 'Backslash \\ quote " hash # star *' },
      ]),
    );

    // Text is emitted as a Typst string literal (#"..."), so backslash and
    // double-quote must be escaped; markup-significant chars (#, *) are inert
    // inside the literal and pass through untouched.
    expect(typ).toContain('#"Backslash \\\\ quote \\" hash # star *"');
  });

  it("sets a running page header and footer when provided", async ({
    partialBlocksToBlocksForTesting,
  }) => {
    const exporter = new TypstExporter(schema, typstDefaultSchemaMappings);

    const typ = await exporter.toTypst(
      partialBlocksToBlocksForTesting(schema, [
        { type: "paragraph", content: "x" },
      ]),
      {
        header: "My Document",
        footer: "#context counter(page).display()",
      },
    );

    expect(typ).toContain(
      '#set page(paper: "a4", margin: 48pt, ' +
        "header: [My Document], footer: [#context counter(page).display()])",
    );
  });

  it("omits header/footer from the page setup by default", async ({
    partialBlocksToBlocksForTesting,
  }) => {
    const exporter = new TypstExporter(schema, typstDefaultSchemaMappings);

    const typ = await exporter.toTypst(
      partialBlocksToBlocksForTesting(schema, [
        { type: "paragraph", content: "x" },
      ]),
    );

    expect(typ).toContain('#set page(paper: "a4", margin: 48pt)');
    expect(typ).not.toContain("header:");
    expect(typ).not.toContain("footer:");
  });

  it("embeds a resolved image as a Typst image() shadow file", async ({
    testResolveFileUrl,
    partialBlocksToBlocksForTesting,
  }) => {
    const exporter = new TypstExporter(schema, typstDefaultSchemaMappings, {
      resolveFileUrl: testResolveFileUrl,
    });

    const typ = await exporter.toTypst(
      partialBlocksToBlocksForTesting(schema, [
        {
          type: "image",
          props: {
            url: "https://placehold.co/60x60.png",
            caption: "Cap",
            previewWidth: 100,
          },
        },
      ]),
    );

    // Real image, not the placeholder rectangle. previewWidth 100px -> 75pt.
    // Asset paths are extension-less: Typst detects the format from the
    // bytes (see registerImageBytes).
    expect(typ).toContain(
      '#figure(image("/assets/asset-0", width: 75.0pt), caption: [#"Cap"], alt: "Cap")',
    );
    // ...and its bytes are collected for the compiler.
    const asset = exporter.assetFiles.get("/assets/asset-0");
    expect(asset).toBeInstanceOf(Uint8Array);
    expect(asset!.byteLength).toBeGreaterThan(0);
  });

  it("keeps nested children outside the parent's alignment scope", async ({
    partialBlocksToBlocksForTesting,
  }) => {
    // Typst's `align` styles everything in its scope, but in the editor a
    // block's alignment applies to its own content only - indenting a block
    // under a right-aligned heading must not right-align the child.
    const exporter = new TypstExporter(schema, typstDefaultSchemaMappings);
    const typ = await exporter.toTypst(
      partialBlocksToBlocksForTesting(schema, [
        {
          type: "heading",
          props: { level: 1, textAlignment: "right" },
          content: "Heading right",
          children: [
            {
              type: "heading",
              props: { level: 2 },
              content: "Heading 2",
            },
          ],
        },
      ]),
    );

    // The parent's own padded block is aligned, and the align scope closes
    // before the children's `#pad` begins...
    expect(typ).toContain(
      '#align(right)[#block(width: 100%, sticky: true, inset: (top: (8pt + 6.9pt), bottom: 6.9pt))[#heading(level: 1, outlined: true)[#"Heading right"]]]\n#pad(left: 1.5em)[',
    );
    // ...so the indented child sits outside that scope, unaligned.
    const child = '#heading(level: 2, outlined: true)[#"Heading 2"]';
    expect(typ).toContain(child);
    expect(typ.indexOf("#pad(left: 1.5em)")).toBeLessThan(typ.indexOf(child));
  });

  it("keeps every heading with the block that follows it", async ({
    partialBlocksToBlocksForTesting,
  }) => {
    // Typst headings are sticky, but stickiness doesn't carry out of the
    // spacing block they're wrapped in - a heading could be left alone at the
    // bottom of a page. So the wrapping block is made sticky, in every path a
    // heading can take: plain, with children, and with a background fill.
    const exporter = new TypstExporter(schema, typstDefaultSchemaMappings);
    const typ = await exporter.toTypst(
      partialBlocksToBlocksForTesting(schema, [
        { type: "heading", content: "Plain" },
        {
          type: "heading",
          content: "With children",
          children: [{ type: "paragraph", content: "Child" }],
        },
        {
          type: "heading",
          props: { backgroundColor: "red" },
          content: "Filled",
        },
        {
          type: "heading",
          props: { backgroundColor: "red" },
          content: "Filled with children",
          children: [{ type: "paragraph", content: "Child" }],
        },
        { type: "paragraph", content: "Not a heading" },
      ]),
    );

    // Every heading sits directly in a sticky block (wrapped exactly once)...
    expect(typ.match(/#heading\(/g)).toHaveLength(4);
    expect(typ.match(/sticky: true, [^\n]*?\[#heading\(/g)).toHaveLength(4);
    // ...and nothing else is: a paragraph may be split from its successor.
    expect(typ.match(/sticky: true/g)).toHaveLength(4);
  });

  it("fails the export when an image can't be resolved", async ({
    partialBlocksToBlocksForTesting,
  }) => {
    // An unreachable image is an environment failure, not expected input -
    // the export fails loudly instead of silently degrading the document
    // (see the error-handling conventions in AGENTS.md).
    const exporter = new TypstExporter(schema, typstDefaultSchemaMappings, {
      resolveFileUrl: async () => {
        throw new Error("offline");
      },
    });

    await expect(
      exporter.toTypst(
        partialBlocksToBlocksForTesting(schema, [
          { type: "image", props: { url: "https://example.com/x.png" } },
        ]),
      ),
    ).rejects.toThrow("offline");
  });

  it("uses automatic tracks for invalid and sparse column widths", async ({
    partialBlocksToBlocksForTesting,
  }) => {
    const [table] = partialBlocksToBlocksForTesting(schema, [
      {
        type: "table",
        content: {
          type: "tableContent",
          rows: [{ cells: ["A", "B", "C", "D", "E", "F", "G", "H"] }],
        },
      },
    ]);
    if (table.type !== "table") {
      throw new Error("expected a table");
    }
    const widths = [80, NaN, Infinity, -Infinity, -48, 0];
    widths[7] = 104.5; // Leave a hole at index 6.
    Object.freeze(widths);
    table.content.columnWidths = widths;
    const exporter = new TypstExporter(schema, typstDefaultSchemaMappings);
    expect(await exporter.toTypst([table])).toContain(
      "columns: (60.0pt, auto, auto, auto, auto, auto, auto, 78.4pt)",
    );
  });

  it("keeps header-column styling on the true column across row spans", async ({
    partialBlocksToBlocksForTesting,
  }) => {
    const exporter = new TypstExporter(schema, typstDefaultSchemaMappings);

    const typ = await exporter.toTypst(
      partialBlocksToBlocksForTesting(schema, [
        {
          type: "table",
          content: {
            type: "tableContent",
            headerCols: 1,
            columnWidths: [100, 100, 100],
            rows: [
              {
                cells: [
                  { type: "tableCell", content: "A", props: { rowspan: 2 } },
                  { type: "tableCell", content: "B1" },
                  { type: "tableCell", content: "C1" },
                ],
              },
              {
                // The first *supplied* cell of this row sits in column two:
                // A still covers column one.
                cells: [
                  { type: "tableCell", content: "B2" },
                  { type: "tableCell", content: "C2" },
                ],
              },
            ],
          },
        },
      ]),
    );

    // Column one is the header column, so A gets the header styling...
    expect(typ).toContain('#strong[#"A"]');
    // ...but B2 - supplied first in its row, yet in column two - must not.
    expect(typ).toContain('#"B2"');
    expect(typ).not.toContain('#strong[#"B2"]');
  });

  it("uses the same mappings, list grouping, and image assets inside a block table", async ({
    setupEditor,
    testResolveFileUrl,
    compileTypstForTesting,
  }) => {
    const tableSchema = BlockNoteSchema.create()
      .except({ blockSpecs: ["table"] })
      .extend({
        blockSpecs: { blockTable, pageBreak: createPageBreakBlockSpec() },
      });
    const { editor } = await setupEditor({
      schema: tableSchema,
      initialContent: [
        {
          type: "blockTable",
          content: {
            type: "blockTableContent",
            headerRows: 1,
            columnWidths: [240],
            rows: [
              {
                cells: [
                  {
                    type: "blockTableCell",
                    props: { backgroundColor: "blue", textAlignment: "right" },
                    content: [{ type: "quote", content: "Mapped header" }],
                  },
                ],
              },
              {
                cells: [
                  {
                    type: "blockTableCell",
                    content: [
                      {
                        type: "numberedListItem",
                        props: { start: 5 },
                        content: "First item",
                        children: [{ type: "pageBreak" }],
                      },
                      {
                        type: "pageBreak",
                        children: [
                          {
                            type: "numberedListItem",
                            props: { start: 12 },
                            content: "Second item",
                          },
                        ],
                      },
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
                                      type: "image",
                                      props: {
                                        url: "https://placehold.co/60x60.png",
                                        caption: "Nested image",
                                      },
                                    },
                                  ],
                                },
                              ],
                            },
                          ],
                        },
                      },
                    ],
                  },
                ],
              },
            ],
          },
        },
      ],
    });
    const exporter = new TypstExporter(
      tableSchema,
      {
        ...typstDefaultSchemaMappings,
        blockMapping: {
          ...typstDefaultSchemaMappings.blockMapping,
          quote: (block, exporter) =>
            `#emph[${exporter.transformInlineContent(block.content).join("")}]`,
        },
      },
      { resolveFileUrl: testResolveFileUrl },
    );

    const typ = await exporter.toTypst(editor.document);

    expect(typ.match(/#table\(/g)).toHaveLength(2);
    expect(typ).toContain("columns: (180.0pt,)");
    expect(typ).toMatch(/table\.header\(table\.cell\(fill: .*align: right\)/);
    expect(typ).toContain('#emph[#"Mapped header"]');
    expect(typ.match(/#enum\(/g)).toHaveLength(2);
    expect(typ).toMatch(
      /#enum\(\s+start: 5,[\s\S]*"First item"[\s\S]*#enum\(\s+start: 12,[\s\S]*"Second item"/,
    );
    expect(typ).not.toContain("#pagebreak(");
    expect(typ).toContain('#figure(image("/assets/asset-0"');
    const pdf = await compileTypstForTesting(typ, {
      assets: exporter.assetFiles,
    });
    expect(pdf.length).toBeGreaterThan(0);
  });

  it("dispatches a custom page-break mapping inside a table cell", async ({
    setupEditor,
  }) => {
    const tableSchema = BlockNoteSchema.create()
      .except({ blockSpecs: ["table"] })
      .extend({
        blockSpecs: { blockTable, pageBreak: createPageBreakBlockSpec() },
      });
    const { editor } = await setupEditor({
      schema: tableSchema,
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
                    content: [{ type: "pageBreak" }],
                  },
                ],
              },
            ],
          },
        },
      ],
    });
    const exporter = new TypstExporter(tableSchema, {
      ...typstDefaultSchemaMappings,
      blockMapping: {
        ...typstDefaultSchemaMappings.blockMapping,
        pageBreak: () => "#text[Custom divider]",
      },
    });

    const typ = await exporter.toTypst(editor.document);

    expect(typ).toContain("#text[Custom divider]");
  });

  it(
    "spans merged table cells and emits a single multi-row header",
    { timeout: 20000 },
    async ({ partialBlocksToBlocksForTesting, compileTypstForTesting }) => {
      const exporter = new TypstExporter(schema, typstDefaultSchemaMappings);

      const typ = await exporter.toTypst(
        partialBlocksToBlocksForTesting(schema, [
          {
            type: "table",
            content: {
              type: "tableContent",
              headerRows: 2,
              // Explicit widths for both tracks: the test-fixture converter
              // would otherwise derive the column count from the first row's
              // cell count, which a merged first-row cell undercounts (the
              // editor always stores full-length columnWidths).
              columnWidths: [100, 100],
              rows: [
                {
                  cells: [
                    {
                      type: "tableCell",
                      content: "Wide header",
                      props: { colspan: 2 },
                    },
                  ],
                },
                { cells: ["H1", "H2"] },
                {
                  // Homogeneous cells: a row is either all inline content or
                  // all tableCell objects (see PartialTableContent).
                  cells: [
                    {
                      type: "tableCell",
                      content: "Tall",
                      props: { rowspan: 2 },
                    },
                    { type: "tableCell", content: "B1" },
                  ],
                },
                { cells: ["B2"] },
              ],
            },
          },
        ]),
      );

      // Merged cells span their tracks, so following cells stay in the right
      // columns...
      expect(typ).toContain("colspan: 2");
      expect(typ).toContain("rowspan: 2");
      // ...and both header rows live in ONE table.header - Typst rejects a
      // table with more than one.
      expect(typ.match(/table\.header\(/g)).toHaveLength(1);
      // The preamble references the bundled code-theme asset, so compiling
      // the markup requires mapping `assetFiles` - the exporter's documented
      // contract for every consumer.
      const pdf = await compileTypstForTesting(typ, {
        assets: exporter.assetFiles,
      });
      expect(pdf.length).toBeGreaterThan(0);
    },
  );

  it("keeps the default colors when a caller forwards undefined for them", async ({
    partialBlocksToBlocksForTesting,
  }) => {
    // A caller forwarding its own optional (`{ colors: maybeColors }`) must
    // not erase the default palette - the constructor defaults per key.
    const exporter = new TypstExporter(schema, typstDefaultSchemaMappings, {
      colors: undefined,
    });

    const typ = await exporter.toTypst(
      partialBlocksToBlocksForTesting(schema, [
        {
          type: "paragraph",
          content: [{ type: "text", text: "x", styles: { textColor: "red" } }],
        },
      ]),
    );

    // Colored through the default palette (COLORS_DEFAULT.red.text).
    expect(typ).toContain('rgb("#994a37")');
  });

  it("renders header-column cells with the header treatment", async ({
    partialBlocksToBlocksForTesting,
  }) => {
    const exporter = new TypstExporter(schema, typstDefaultSchemaMappings);

    const typ = await exporter.toTypst(
      partialBlocksToBlocksForTesting(schema, [
        {
          type: "table",
          content: {
            type: "tableContent",
            headerCols: 1,
            rows: [{ cells: ["R1", "V1"] }, { cells: ["R2", "V2"] }],
          },
        },
      ]),
    );

    // The first column is a header column: its cells are bold (the editor's
    // header treatment), while the data cells stay plain...
    expect(typ).toContain('#strong[#"R1"]');
    expect(typ).toContain('#strong[#"R2"]');
    expect(typ).not.toContain('#strong[#"V1"]');
    expect(typ).not.toContain('#strong[#"V2"]');
    // ...and with no header ROWS there is no table.header call.
    expect(typ).not.toContain("table.header(");
  });

  it("renders a placeholder figure only for a *named* image without a URL", async ({
    partialBlocksToBlocksForTesting,
  }) => {
    const exporter = new TypstExporter(schema, typstDefaultSchemaMappings);

    // Neither URL nor name: the editor's un-uploaded "Add image"
    // placeholder - an editing affordance, exported as nothing (the same
    // rule as the other media blocks).
    const empty = await exporter.toTypst(
      partialBlocksToBlocksForTesting(schema, [
        { type: "image", props: { caption: "Later" } },
      ]),
    );
    expect(empty).not.toContain("#figure(");

    const typ = await exporter.toTypst(
      partialBlocksToBlocksForTesting(schema, [
        { type: "image", props: { name: "chart.png" } },
      ]),
    );

    // A named image with nothing to embed yet - a placeholder rectangle in
    // a Figure that still carries alt text (PDF/UA requires one on every
    // figure).
    expect(typ).toContain("#figure(rect(");
    expect(typ).toContain('alt: "chart.png"');
    // No *image* assets registered (assetFiles always carries the code
    // highlighting theme).
    expect(
      [...exporter.assetFiles.keys()].filter((key) =>
        key.startsWith("/assets/asset-"),
      ),
    ).toHaveLength(0);
  });
});
