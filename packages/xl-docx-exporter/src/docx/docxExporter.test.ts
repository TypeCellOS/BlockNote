import {
  Block,
  BlockNoteSchema,
  defaultBlockSpecs,
  createPageBreakBlockSpec,
  PartialBlock,
} from "@blocknote/core";
import {
  blockTable,
  TableBlockSchema,
} from "@blocknote/core/blocks/block-table";
import { de } from "@blocknote/core/locales";
import { readFileSync } from "node:fs";
import { testDocument } from "../../../../tests/src/fixtures/exporters/testDocument.js";
import { unreadableFontBlob } from "../../../../tests/src/fixtures/exporters/unreadableFont.js";
import {
  BlobReader,
  Entry,
  FileEntry,
  TextWriter,
  ZipReader,
} from "@zip.js/zip.js";
import {
  Document,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
} from "docx";
import { describe, expect } from "vite-plus/test";
import xmlFormat from "xml-formatter";
import { docxDefaultSchemaMappings } from "./defaultSchema/index.js";
import { DOCXExporter } from "./docxExporter.js";
import { createDOCXParagraph } from "./mapping.js";
import { ColumnBlock, ColumnListBlock } from "@blocknote/xl-multi-column";
import {
  readDocumentImages,
  readExportedImages,
} from "./imageRelationships.testUtil.js";

const schema = BlockNoteSchema.create();
const fullDocumentSchema = BlockNoteSchema.create({
  blockSpecs: {
    ...defaultBlockSpecs,
    pageBreak: createPageBreakBlockSpec(),
    column: ColumnBlock,
    columnList: ColumnListBlock,
  },
});

// The full-document snapshots still use the default embedded fonts. For
// focused XML assertions, don't repeatedly compress those unrelated binaries.
const xmlOnlyOptions = {
  sectionOptions: {},
  documentOptions: { fonts: [] },
};

function getZIPEntryContent(entries: Entry[], fileName: string) {
  const entry = entries.find(
    (entry): entry is FileEntry =>
      entry.filename === fileName && !entry.directory,
  );
  if (!entry?.getData) {
    throw new Error(`Missing DOCX entry: ${fileName}`);
  }

  return entry.getData(new TextWriter());
}

describe("exporter", () => {
  it("rejects a TrueType table that points past the font file", async () => {
    const regular = readFileSync(
      new URL(
        "../../../../shared/assets/fonts/GeistMono-Regular.ttf",
        import.meta.url,
      ),
    );
    regular.writeUInt32BE(regular.length + 4, 20);
    const exporter = new DOCXExporter(schema, docxDefaultSchemaMappings, {
      fonts: [{ name: "Geist Mono", regular }],
    });
    await expect(exporter.toBlob([])).rejects.toThrow(
      "Invalid TrueType table directory.",
    );
  });

  it("identifies an unreadable face in the export error", async () => {
    const regular = await unreadableFontBlob();
    const exporter = new DOCXExporter(schema, docxDefaultSchemaMappings, {
      fonts: [{ name: "Marianne", regular }],
    });
    await expect(exporter.toBlob([])).rejects.toMatchObject({
      name: "FontEmbeddingError",
      family: "Marianne",
      face: "regular",
      message: expect.stringContaining("Could not read the font file."),
    });
  });

  it("rejects duplicate custom font families before reading their faces", async () => {
    const font = { name: "Marianne", regular: new Blob([]) };
    const exporter = new DOCXExporter(schema, docxDefaultSchemaMappings, {
      fonts: [font, font],
    });
    await expect(exporter.toBlob([])).rejects.toThrow(
      'duplicate font family "Marianne"',
    );
  });

  it("fails export when a supplied face is a webfont", async () => {
    const exporter = new DOCXExporter(schema, docxDefaultSchemaMappings, {
      fonts: [
        { name: "Marianne", regular: new Blob(["wOF2"], { type: "font/ttf" }) },
      ],
    });
    await expect(exporter.toBlob([])).rejects.toMatchObject({
      name: "FontEmbeddingError",
      message: expect.stringContaining("Marianne regular: WOFF2"),
    });
    await expect(exporter.toBlob([], xmlOnlyOptions)).resolves.toBeInstanceOf(
      Blob,
    );
  });

  it("packs native rich cells with independent list runs across overlapping exports", async ({
    onTestFinished,
    setupEditor,
  }) => {
    const mixedSchema = schema.extend({ blockSpecs: { blockTable } });
    const { editor } = await setupEditor({
      schema: mixedSchema,
      initialContent: [
        {
          type: "blockTable",
          content: {
            type: "blockTableContent",
            headerRows: 1,
            headerCols: 1,
            columnWidths: [90, undefined, 120],
            rows: [
              {
                cells: [
                  {
                    type: "blockTableCell",
                    props: {
                      rowspan: 2,
                      colspan: 2,
                      backgroundColor: "yellow",
                      textColor: "red",
                      textAlignment: "center",
                    },
                    content: [{ type: "paragraph", content: "Heading" }],
                  },
                  {
                    type: "blockTableCell",
                    content: [
                      {
                        type: "numberedListItem",
                        props: { start: 5 },
                        content: "Five",
                      },
                      { type: "numberedListItem", content: "Six" },
                    ],
                  },
                ],
              },
              {
                cells: [
                  {
                    type: "blockTableCell",
                    content: [
                      { type: "numberedListItem", content: "One" },
                      { type: "quote", content: "Custom quote" },
                      {
                        type: "table",
                        content: {
                          type: "tableContent",
                          rows: [{ cells: ["Nested simple"] }],
                        },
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
                                      type: "numberedListItem",
                                      props: { start: 7 },
                                      content: "Nested rich",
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
              {
                cells: [
                  {
                    type: "blockTableCell",
                    content: [{ type: "paragraph", content: "Row heading" }],
                  },
                  { type: "blockTableCell" },
                  { type: "blockTableCell" },
                ],
              },
            ],
          },
        },
        { type: "numberedListItem", content: "Outside" },
      ],
    });
    const exporter = new DOCXExporter(mixedSchema, {
      ...docxDefaultSchemaMappings,
      blockMapping: {
        ...docxDefaultSchemaMappings.blockMapping,
        quote: (block, exporter) =>
          new Paragraph({
            children: [
              new TextRun("Mapped: "),
              ...exporter.transformInlineContent(block.content),
            ],
          }),
      },
    });
    const blocks = editor.document;
    const [blob, overlappingBlob] = await Promise.all([
      exporter.toBlob(blocks, xmlOnlyOptions),
      exporter.toBlob(blocks.slice(-1), xmlOnlyOptions),
    ]);
    const zip = new ZipReader(new BlobReader(blob));
    onTestFinished(() => zip.close());
    const entries = await zip.getEntries();
    const xml = await getZIPEntryContent(entries, "word/document.xml");

    expect(xml).toContain(
      '<w:gridCol w:w="1350"/><w:gridCol w:w="1800"/><w:gridCol w:w="1800"/>',
    );
    expect(xml).toContain("<w:tblHeader/>");
    expect(xml).toMatch(
      /<w:tcPr><w:tcW w:type="dxa" w:w="3150"\/><w:gridSpan w:val="2"\/><w:vMerge w:val="restart"\/><w:shd[^>]*w:fill="[^"]+"/,
    );
    expect(xml).toMatch(
      /<w:tr><w:tc><w:tcPr>[^]*?<w:vMerge w:val="continue"\/>[^]*?<\/w:tc><w:tc>[^]*?>One<\/w:t>/,
    );
    expect(xml).toMatch(
      /<w:jc w:val="center"\/>[^]*?<w:rPr><w:b\/><w:bCs\/><w:color w:val="[^"]+"\/><\/w:rPr><w:t xml:space="preserve">Heading<\/w:t>/,
    );
    expect(xml).toMatch(
      /<w:rPr><w:b\/><w:bCs\/><\/w:rPr><w:t xml:space="preserve">Row heading<\/w:t>/,
    );
    expect(xml).toContain("Mapped: ");
    expect(xml).toContain("Custom quote");
    expect(xml.match(/<w:gridCol w:w="1500"\/>/g)).toHaveLength(2);
    expect(xml).toMatch(/Nested rich<\/w:t>[^]*?<\/w:tbl><w:p\/><\/w:tc>/);
    expect(
      renderListNumbers(
        xml,
        await getZIPEntryContent(entries, "word/numbering.xml"),
      ),
    ).toEqual(["5. Five", "6. Six", "1. One", "7. Nested rich", "1. Outside"]);
    const overlappingZip = new ZipReader(new BlobReader(overlappingBlob));
    onTestFinished(() => overlappingZip.close());
    const overlappingEntries = await overlappingZip.getEntries();
    expect(
      renderListNumbers(
        await getZIPEntryContent(overlappingEntries, "word/document.xml"),
        await getZIPEntryContent(overlappingEntries, "word/numbering.xml"),
      ),
    ).toEqual(["1. Outside"]);
  });

  it("supports replacing or delegating to the stock rich table mapping", async ({
    onTestFinished,
    setupEditor,
  }) => {
    const mixedSchema = schema.extend({ blockSpecs: { blockTable } });
    const { editor } = await setupEditor({
      schema: mixedSchema,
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
                    content: [{ type: "numberedListItem", content: "Inside" }],
                  },
                ],
              },
            ],
          },
        },
      ],
    });
    const stockMapping = docxDefaultSchemaMappings.blockMapping.blockTable;
    if (typeof stockMapping !== "function") {
      throw new Error("Expected a stock DOCX blockTable mapping function");
    }

    const replacement = new DOCXExporter(mixedSchema, {
      ...docxDefaultSchemaMappings,
      blockMapping: {
        ...docxDefaultSchemaMappings.blockMapping,
        blockTable: () => new Paragraph("Replacement table"),
      },
    });
    const blob = await replacement.toBlob(editor.document, xmlOnlyOptions);
    const zip = new ZipReader(new BlobReader(blob));
    onTestFinished(() => zip.close());
    const xml = await getZIPEntryContent(
      await zip.getEntries(),
      "word/document.xml",
    );
    expect(xml).toContain("Replacement table");
    expect(xml).not.toContain("<w:tbl>");

    const delegating = new DOCXExporter(mixedSchema, {
      ...docxDefaultSchemaMappings,
      blockMapping: {
        ...docxDefaultSchemaMappings.blockMapping,
        blockTable: (...args) => stockMapping(...args),
      },
    });
    const delegatedBlob = await delegating.toBlob(
      editor.document,
      xmlOnlyOptions,
    );
    const delegatedZip = new ZipReader(new BlobReader(delegatedBlob));
    onTestFinished(() => delegatedZip.close());
    const entries = await delegatedZip.getEntries();
    const delegatedXml = await getZIPEntryContent(entries, "word/document.xml");
    expect(delegatedXml).toContain("<w:tbl>");
    expect(
      renderListNumbers(
        delegatedXml,
        await getZIPEntryContent(entries, "word/numbering.xml"),
      ),
    ).toEqual(["1. Inside"]);
  });

  it(
    "should export a document",
    { timeout: 10000 },
    async ({ testResolveFileUrl }) => {
      const exporter = new DOCXExporter(
        fullDocumentSchema,
        docxDefaultSchemaMappings,
        { resolveFileUrl: testResolveFileUrl },
      );
      const doc = await exporter.toDocxJsDocument(testDocument, {
        sectionOptions: {},
        documentOptions: {},
        locale: "en-US",
      });

      const blob = await Packer.toBlob(doc);
      const zip = new ZipReader(new BlobReader(blob));
      const entries = await zip.getEntries();

      const fontTable = await getZIPEntryContent(entries, "word/fontTable.xml");
      const inter = fontTable.match(
        /<w:font w:name="Inter 18pt">.*?<\/w:font>/,
      )?.[0];
      for (const variant of ["Regular", "Bold", "Italic", "BoldItalic"]) {
        expect(inter).toContain(`<w:embed${variant} `);
      }
      const geist = fontTable.match(
        /<w:font w:name="Geist Mono">.*?<\/w:font>/,
      )?.[0];
      expect(geist).toContain("<w:embedRegular ");
      expect(
        entries.filter((entry) => entry.filename.endsWith(".odttf")),
      ).toHaveLength(5);

      await expect(
        prettify(await getZIPEntryContent(entries, "word/document.xml")),
      ).toMatchFileSnapshot("__snapshots__/basic/document.xml");
      await expect(
        prettify(await getZIPEntryContent(entries, "word/styles.xml")),
      ).toMatchFileSnapshot(await stylesSnapshotPath("basic"));
    },
  );

  it("keeps a grid track for each invalid or missing column width", async ({
    partialBlocksToBlocksForTesting,
    testResolveFileUrl,
  }) => {
    const [table] = partialBlocksToBlocksForTesting(schema, [
      {
        type: "table",
        content: {
          type: "tableContent",
          rows: [
            {
              cells: [
                { type: "tableCell", props: { colspan: 8 }, content: "Header" },
              ],
            },
            { cells: ["A", "B", "C", "D", "E", "F", "G", "H"] },
          ],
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
    const exporter = new DOCXExporter(schema, docxDefaultSchemaMappings, {
      resolveFileUrl: testResolveFileUrl,
    });
    const blob = await exporter.toBlob([table], xmlOnlyOptions);
    const zip = new ZipReader(new BlobReader(blob));
    const xml = await getZIPEntryContent(
      await zip.getEntries(),
      "word/document.xml",
    );
    await zip.close();
    expect(
      Array.from(xml.matchAll(/<w:gridCol w:w="([^"]+)"\/>/g), ([, w]) => w),
    ).toEqual(["1200", "1800", "1800", "1800", "1800", "0", "1800", "1567"]);
    expect(xml).toContain('<w:gridSpan w:val="8"/>');
  });

  it.each(["blob", "arrayBuffer", "uint8Array"] as const)(
    "selects installed families independently of embedded families supplied as %s",
    async (source) => {
      const geist = new Uint8Array(
        readFileSync(
          new URL(
            "../../../../shared/assets/fonts/GeistMono-Regular.ttf",
            import.meta.url,
          ),
        ),
      );
      const exporter = new DOCXExporter(schema, docxDefaultSchemaMappings, {
        fontFamily: "Geist Mono",
        monoFontFamily: "Code & Mono",
        fonts: [
          {
            name: "Geist Mono",
            regular: {
              blob: new Blob([geist]),
              arrayBuffer: geist.buffer,
              uint8Array: geist,
            }[source],
          },
        ],
      });
      const zip = new ZipReader(new BlobReader(await exporter.toBlob([])));
      try {
        const entries = await zip.getEntries();
        const styles = await getZIPEntryContent(entries, "word/styles.xml");
        const fonts = await getZIPEntryContent(entries, "word/fontTable.xml");
        expect(styles).toContain('w:ascii="Geist Mono"');
        expect(styles).toContain('w:ascii="Code &amp; Mono"');
        expect(fonts).not.toContain("Code &amp; Mono");
        expect(fonts).not.toContain("Inter 18pt");
        expect(
          entries.filter((entry) => entry.filename.endsWith(".odttf")),
        ).toHaveLength(1);
        expect(fonts.match(/<w:font w:name="Geist Mono">/g)).toHaveLength(1);
      } finally {
        await zip.close();
      }
    },
  );

  it("uses the combined bundle with a rich-only schema and sanitizes its track widths", async ({
    partialBlocksToBlocksForTesting,
  }) => {
    const schema = TableBlockSchema.create();
    const [table] = partialBlocksToBlocksForTesting(schema, [
      {
        type: "blockTable",
        content: {
          type: "blockTableContent",
          rows: [
            {
              cells: [
                {
                  type: "blockTableCell",
                  props: { colspan: 8 },
                  content: [{ type: "paragraph", content: "Merged rich cell" }],
                },
              ],
            },
          ],
        },
      },
    ]);
    if (table.type !== "blockTable") {
      throw new Error("expected a block table");
    }
    const widths = [80, NaN, Infinity, -Infinity, -48, 0];
    widths[7] = Number.MAX_VALUE; // Leave a hole at index 6.
    Object.freeze(widths);
    table.content.columnWidths = widths;

    const exporter = new DOCXExporter(schema, docxDefaultSchemaMappings);
    const blob = await exporter.toBlob([table], xmlOnlyOptions);
    const zip = new ZipReader(new BlobReader(blob));
    const xml = await getZIPEntryContent(
      await zip.getEntries(),
      "word/document.xml",
    );
    await zip.close();

    expect(
      Array.from(
        xml.matchAll(/<w:gridCol w:w="([^"]+)"\/>/g),
        ([, width]) => width,
      ),
    ).toEqual(["1200", "1800", "1800", "1800", "1800", "1800", "1800", "1800"]);
    expect(xml).toContain(
      '<w:tcW w:type="dxa" w:w="13800"/><w:gridSpan w:val="8"/>',
    );
  });

  it("should resolve distinct and repeated images to their original bytes in drawing order", async ({
    partialBlocksToBlocksForTesting,
  }) => {
    const first = Uint8Array.from(
      Buffer.from(
        "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
        "base64",
      ),
    );
    const second = first.slice();
    second[13] = 255; // Different palette, still a complete 1x1 GIF.
    const exporter = new DOCXExporter(schema, docxDefaultSchemaMappings, {
      resolveFileUrl: async (url) =>
        new Blob([url === "first.gif" ? first : second], { type: "image/gif" }),
    });
    const doc = await exporter.toDocxJsDocument(
      partialBlocksToBlocksForTesting(schema, [
        { type: "image", props: { url: "first.gif" } },
        { type: "image", props: { url: "second.gif" } },
        { type: "image", props: { url: "first.gif" } },
      ]),
    );
    const entries = await new ZipReader(
      new BlobReader(await Packer.toBlob(doc)),
    ).getEntries();
    const { images } = await readDocumentImages(entries);
    expect(images).toEqual([first, second, first]);
    expect(
      entries.filter(
        (entry) => !entry.directory && entry.filename.startsWith("word/media/"),
      ),
    ).toHaveLength(2);
  });

  it("embeds native images with their actual formats and pixel aspect ratios", async ({
    partialBlocksToBlocksForTesting,
  }) => {
    const png = Uint8Array.from(
      Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAABgAAAAMCAYAAAB4MH11AAAAJUlEQVR4nGN8KKn8n4EEIP/8LiMp6plIUUwOGLVg1IJRC4aDBQAHagQYwFnk8gAAAABJRU5ErkJggg==",
        "base64",
      ),
    );
    const svg = new TextEncoder().encode(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0, 0,  24, 12"><rect width="12" height="12"/></svg>',
    );
    // 24×12 JPEG with EXIF orientation 6 (90° clockwise).
    const jpeg = Uint8Array.from(
      Buffer.from(
        "/9j/4AAQSkZJRgABAQAAAQABAAD/4QAiRXhpZgAATU0AKgAAAAgAAQESAAMAAAABAAYAAAAAAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAAMABgBAREA/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAA/AIYAP//Z",
        "base64",
      ),
    );
    // 24×12 BMP with a BITMAPCOREHEADER (16-bit dimensions).
    const bmp = Uint8Array.from(
      Buffer.from(
        "Qk1QAAAAAAAAACAAAAAMAAAAGAAMAAEAAQAAAAD///8AAP8AAAD/AAAA/wAAAP8AAAD/AAAA/wAAAP8AAAD/AAAA/wAAAP8AAAD/AAAA/wA=",
        "base64",
      ),
    );
    const sources = new Map([
      ["first", png],
      ["second", svg],
      ["third", jpeg],
      ["fourth", bmp],
    ]);
    const exporter = new DOCXExporter(schema, docxDefaultSchemaMappings, {
      // Neither the file name nor the Blob's MIME type is reliable.
      resolveFileUrl: async (url) =>
        new Blob([sources.get(url)!], { type: "image/gif" }),
    });

    const docx = await exporter.toBlob(
      partialBlocksToBlocksForTesting(schema, [
        { type: "image", props: { url: "first", previewWidth: 96 } },
        { type: "image", props: { url: "second", previewWidth: 96 } },
        { type: "image", props: { url: "third", previewWidth: 96 } },
        { type: "image", props: { url: "fourth", previewWidth: 96 } },
      ]),
      xmlOnlyOptions,
    );
    const { images, relationships, document } = await readExportedImages(docx);

    expect(images).toEqual([png, expect.any(Uint8Array), svg, jpeg, bmp]);
    expect(relationships.match(/Target="media\/[^"]+\.png"/g)).toHaveLength(2);
    expect(relationships).toMatch(/Target="media\/[^"]+\.svg"/);
    expect(relationships).toMatch(/Target="media\/[^"]+\.jpg"/);
    expect(relationships).toMatch(/Target="media\/[^"]+\.bmp"/);
    expect(document.match(/<wp:extent cx="914400" cy="457200"/g)).toHaveLength(
      4,
    );
  });

  it("links to WebP when exporting headlessly without a converted image", async ({
    partialBlocksToBlocksForTesting,
  }) => {
    const url = "https://example.test/image.webp";
    const webp = Uint8Array.from(
      Buffer.from(
        "UklGRigAAABXRUJQVlA4TBsAAAAvF8ACEA8wGRM+I/Mf8BASEB74v1a3IKL/kQwA",
        "base64",
      ),
    );
    const exporter = new DOCXExporter(schema, docxDefaultSchemaMappings, {
      resolveFileUrl: async () => new Blob([webp], { type: "image/webp" }),
    });

    const docx = await exporter.toBlob(
      partialBlocksToBlocksForTesting(schema, [
        { type: "image", props: { url, name: "Example", caption: "Caption" } },
      ]),
      xmlOnlyOptions,
    );
    const { images, relationships, document } = await readExportedImages(docx);

    expect(images).toEqual([]);
    expect(relationships).toContain(`Target="${url}" TargetMode="External"`);
    expect(document).toContain("<w:hyperlink");
    expect(document).toContain(">Example</w:t>");
    expect(document).toContain(">Caption</w:t>");
  });

  it(
    "should export a document with custom document options",
    { timeout: 10000 },
    async ({ testResolveFileUrl }) => {
      const exporter = new DOCXExporter(
        fullDocumentSchema,
        docxDefaultSchemaMappings,
        { resolveFileUrl: testResolveFileUrl },
      );

      const doc = await exporter.toDocxJsDocument(testDocument, {
        locale: "en-US",
        documentOptions: {
          creator: "John Doe",
        },
        sectionOptions: {
          headers: {
            default: {
              options: {
                children: [
                  new Paragraph({ children: [new TextRun("Header")] }),
                ],
              },
            },
          },
          footers: {
            default: {
              options: {
                children: [
                  new Paragraph({ children: [new TextRun("Footer")] }),
                ],
              },
            },
          },
        },
      });

      const blob = await Packer.toBlob(doc);

      const zip = new ZipReader(new BlobReader(blob));
      const entries = await zip.getEntries();

      // files related to header / footer
      await expect(
        prettify((await readDocumentImages(entries)).relationships),
      ).toMatchFileSnapshot(
        "__snapshots__/withCustomOptions/document.xml.rels",
      );

      await expect(
        prettify(await getZIPEntryContent(entries, "word/header1.xml")),
      ).toMatchFileSnapshot("__snapshots__/withCustomOptions/header1.xml");

      await expect(
        prettify(await getZIPEntryContent(entries, "word/footer1.xml")),
      ).toMatchFileSnapshot("__snapshots__/withCustomOptions/footer1.xml");

      // has author data
      await expect(
        prettify(await getZIPEntryContent(entries, "docProps/core.xml")),
      ).toMatchFileSnapshot("__snapshots__/withCustomOptions/core.xml");
    },
  );

  it("should indent nested paragraphs but not list items", async ({
    testResolveFileUrl,
    partialBlocksToBlocksForTesting,
  }) => {
    const exporter = new DOCXExporter(schema, docxDefaultSchemaMappings, {
      resolveFileUrl: testResolveFileUrl,
    });
    const doc = await exporter.toDocxJsDocument(
      partialBlocksToBlocksForTesting(schema, [
        {
          type: "paragraph",
          content: "root",
          children: [
            {
              type: "paragraph",
              content: "child",
              children: [{ type: "paragraph", content: "grandchild" }],
            },
            {
              type: "numberedListItem",
              content: "numbered",
              children: [
                {
                  type: "bulletListItem",
                  content: "bullet",
                  children: [{ type: "paragraph", content: "under-list" }],
                },
              ],
            },
          ],
        },
      ]),
      { ...xmlOnlyOptions, locale: "en-US" },
    );
    const zip = new ZipReader(new BlobReader(await Packer.toBlob(doc)));
    const xml = await getZIPEntryContent(
      await zip.getEntries(),
      "word/document.xml",
    );
    const paragraphs = xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) ?? [];

    expect(
      paragraphs.map((paragraph) => ({
        text: [...paragraph.matchAll(/<w:t(?: [^>]*)?>(.*?)<\/w:t>/g)]
          .map((match) => match[1])
          .join(""),
        tabs: (paragraph.match(/<w:tab\/>/g) ?? []).length,
        numbered: paragraph.includes("<w:numPr>"),
      })),
    ).toEqual([
      { text: "root", tabs: 0, numbered: false },
      { text: "child", tabs: 1, numbered: false },
      { text: "grandchild", tabs: 2, numbered: false },
      { text: "numbered", tabs: 0, numbered: true },
      { text: "bullet", tabs: 0, numbered: true },
      { text: "under-list", tabs: 3, numbered: false },
    ]);
  });

  it("should use mapping-declared indentation instead of block names", async ({
    partialBlocksToBlocksForTesting,
  }) => {
    const exporter = new DOCXExporter(schema, {
      ...docxDefaultSchemaMappings,
      blockMapping: {
        ...docxDefaultSchemaMappings.blockMapping,
        paragraph: (block, exporter, level) =>
          createDOCXParagraph({
            children: exporter.transformInlineContent(block.content),
            numbering: { reference: "blocknote-numbered-list", level },
          }),
        // Replacing a built-in list mapping with a plain paragraph must not
        // silently retain the built-in mapping's indentation behavior.
        numberedListItem: () => new Paragraph("plain replacement"),
        // Raw custom paragraphs still work, but must opt into the helper to
        // declare numbering indentation without relying on private docx fields.
        heading: () =>
          new Paragraph({
            text: "raw numbered paragraph",
            numbering: { reference: "blocknote-numbered-list", level: 2 },
          }),
      },
    });
    const doc = await exporter.toDocxJsDocument(
      partialBlocksToBlocksForTesting(schema, [
        {
          type: "numberedListItem",
          children: [
            {
              type: "paragraph",
              content: "custom numbered paragraph",
              children: [{ type: "numberedListItem" }, { type: "heading" }],
            },
          ],
        },
      ]),
      xmlOnlyOptions,
    );
    const zip = new ZipReader(new BlobReader(await Packer.toBlob(doc)));
    const xml = await getZIPEntryContent(
      await zip.getEntries(),
      "word/document.xml",
    );
    const paragraphs = xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) ?? [];
    expect(
      paragraphs.map((paragraph) => ({
        tabs: (paragraph.match(/<w:tab\/>/g) ?? []).length,
        numbered: paragraph.includes("<w:numPr>"),
      })),
    ).toEqual([
      { tabs: 0, numbered: false },
      { tabs: 0, numbered: true },
      { tabs: 2, numbered: false },
      { tabs: 2, numbered: true },
    ]);
  });

  it("should pass real paragraphs to custom child-placement mappings", async ({
    partialBlocksToBlocksForTesting,
  }) => {
    const exporter = new DOCXExporter(schema, {
      ...docxDefaultSchemaMappings,
      blockMapping: {
        ...docxDefaultSchemaMappings.blockMapping,
        paragraph: {
          withChildren: (_block, _exporter, _level, _index, children) =>
            new Table({
              rows: [
                new TableRow({
                  children: [
                    new TableCell({
                      children: children.flat().map((child) => {
                        expect(child).toBeInstanceOf(Paragraph);
                        if (!(child instanceof Paragraph)) {
                          throw new Error("Expected a docx paragraph");
                        }
                        return child;
                      }),
                    }),
                  ],
                }),
              ],
            }),
        },
      },
    });
    const doc = await exporter.toDocxJsDocument(
      partialBlocksToBlocksForTesting(schema, [
        {
          type: "paragraph",
          children: [
            { type: "bulletListItem", content: "bullet" },
            { type: "numberedListItem", content: "numbered" },
          ],
        },
      ]),
      xmlOnlyOptions,
    );
    const zip = new ZipReader(new BlobReader(await Packer.toBlob(doc)));
    const xml = await getZIPEntryContent(
      await zip.getEntries(),
      "word/document.xml",
    );
    expect((xml.match(/<w:numPr>/g) ?? []).length).toBe(2);
  });

  it.for(["document", "columnList", "column"] as const)(
    "should reject invalid layout results in a %s",
    async (context, { partialBlocksToBlocksForTesting }) => {
      const exporter = new DOCXExporter(
        fullDocumentSchema,
        docxDefaultSchemaMappings,
      );
      const blocks: PartialBlock<
        typeof fullDocumentSchema.blockSchema,
        typeof fullDocumentSchema.inlineContentSchema,
        typeof fullDocumentSchema.styleSchema
      >[] =
        context === "document"
          ? [{ type: "column", children: [{ type: "paragraph" }] }]
          : context === "columnList"
            ? [{ type: "columnList", children: [{ type: "paragraph" }] }]
            : [
                {
                  type: "columnList",
                  children: [
                    { type: "column", children: [{ type: "column" }] },
                  ],
                },
              ];
      const error =
        context === "columnList"
          ? "DOCX columnList children must be columns"
          : `DOCX ${context} cannot contain a column directly`;
      await expect(
        exporter.transformBlocks(
          partialBlocksToBlocksForTesting(fullDocumentSchema, blocks),
        ),
      ).rejects.toThrow(error);
    },
  );

  it(
    "should clamp list nesting deeper than DOCX supports",
    { timeout: 10000 },
    async ({ testResolveFileUrl, partialBlocksToBlocksForTesting }) => {
      // A list nested `depth` items deep, i.e. nesting levels 0..depth-1.
      const nestedList = (depth: number) => {
        type SchemaPartialBlock = PartialBlock<
          typeof schema.blockSchema,
          typeof schema.inlineContentSchema,
          typeof schema.styleSchema
        >;

        let block: SchemaPartialBlock = {
          type: "bulletListItem",
          content: `level ${depth}`,
        };
        for (let i = depth - 1; i >= 1; i--) {
          block = {
            type: "bulletListItem",
            content: `level ${i}`,
            children: [block],
          };
        }
        return [block];
      };
      const exporter = new DOCXExporter(schema, docxDefaultSchemaMappings, {
        resolveFileUrl: testResolveFileUrl,
      });

      // Deeper than the 9 levels the numbering config defines. Without
      // clamping, `docx` throws "Level cannot be greater than 9" and the whole
      // export fails.
      const doc = await exporter.toDocxJsDocument(
        partialBlocksToBlocksForTesting(schema, nestedList(12)),
        { ...xmlOnlyOptions, locale: "en-US" },
      );

      const blob = await Packer.toBlob(doc);
      const zip = new ZipReader(new BlobReader(blob));
      const entries = await zip.getEntries();
      const documentXml = await getZIPEntryContent(
        entries,
        "word/document.xml",
      );

      const levels = [...documentXml.matchAll(/<w:ilvl w:val="(\d+)"\/>/g)].map(
        (match) => Number(match[1]),
      );

      // Every item is still exported, and every level it references is one the
      // numbering config actually defines (0-8) - levels past that are pinned
      // to the deepest defined level rather than dropped or left undefined.
      expect(levels).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 8, 8, 8]);
    },
  );

  it(
    "should use distinct bullet symbols per nesting level",
    { timeout: 10000 },
    async ({ testResolveFileUrl, partialBlocksToBlocksForTesting }) => {
      const exporter = new DOCXExporter(schema, docxDefaultSchemaMappings, {
        resolveFileUrl: testResolveFileUrl,
      });

      const doc = await exporter.toDocxJsDocument(
        partialBlocksToBlocksForTesting(schema, [
          { type: "bulletListItem", content: "level 0" },
        ]),
        { ...xmlOnlyOptions, locale: "en-US" },
      );

      const numberingXml = await getZIPEntryContent(
        await new ZipReader(
          new BlobReader(await Packer.toBlob(doc)),
        ).getEntries(),
        "word/numbering.xml",
      );

      // numbering.xml defines both the numbered and bullet abstract numberings,
      // each with a `w:lvl` per depth. Pick out the bullet levels (numFmt
      // "bullet") and read each level's glyph (`w:lvlText`) by depth (`w:ilvl`).
      const bulletTextByLevel = new Map<number, string>();
      for (const block of numberingXml.matchAll(
        /<w:lvl\b[^>]*w:ilvl="(\d+)"[^>]*>([\s\S]*?)<\/w:lvl>/g,
      )) {
        const body = block[2];
        if (!/<w:numFmt w:val="bullet"\/>/.test(body)) {
          continue;
        }
        const text = body.match(/<w:lvlText w:val="([^"]*)"/);
        if (text) {
          bulletTextByLevel.set(Number(block[1]), text[1]);
        }
      }

      // The first three levels must be visually distinct (not all "•"), matching
      // how Word/LibreOffice/Google Docs render nested bullets (#2226).
      expect([0, 1, 2].map((level) => bulletTextByLevel.get(level))).toEqual([
        "•",
        "○",
        "▪",
      ]);
    },
  );

  it.for(["plain parent", "legacy parent", "legacy child"] as const)(
    "should restart nested lists with a custom %s mapping",
    async (variant, { partialBlocksToBlocksForTesting }) => {
      const exporter = new DOCXExporter(schema, {
        ...docxDefaultSchemaMappings,
        blockMapping: {
          ...docxDefaultSchemaMappings.blockMapping,
          ...(variant === "legacy child"
            ? {
                numberedListItem: (block, exporter, level, instance) =>
                  createDOCXParagraph({
                    children: exporter.transformInlineContent(block.content),
                    numbering: {
                      reference: "blocknote-numbered-list",
                      level,
                      instance,
                    },
                  }),
              }
            : {
                bulletListItem: (block, exporter, level, instance) =>
                  variant === "plain parent"
                    ? new Paragraph("plain parent")
                    : createDOCXParagraph({
                        children: exporter.transformInlineContent(
                          block.content,
                        ),
                        numbering: {
                          reference: "blocknote-bullet-list",
                          level,
                          instance,
                        },
                      }),
              }),
        },
      });
      const blocks = partialBlocksToBlocksForTesting(schema, [
        {
          type: "bulletListItem",
          content: "parent one",
          children: [
            { type: "numberedListItem", content: "child one" },
            { type: "numberedListItem", content: "child two" },
          ],
        },
        {
          type: "bulletListItem",
          content: "parent two",
          children: [
            { type: "numberedListItem", content: "child three" },
            { type: "numberedListItem", content: "child four" },
          ],
        },
      ]);
      const entries = await new ZipReader(
        new BlobReader(await exporter.toBlob(blocks, xmlOnlyOptions)),
      ).getEntries();
      const xml = await getZIPEntryContent(entries, "word/document.xml");
      const childIds = [...xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)]
        .filter((match) => match[0].includes("child "))
        .map((match) => match[0].match(/<w:numId w:val="(\d+)"\/>/)?.[1]);
      expect(childIds).toHaveLength(4);
      expect(childIds[0]).toBeDefined();
      expect(childIds[2]).toBeDefined();
      expect(childIds[0]).toBe(childIds[1]);
      expect(childIds[2]).toBe(childIds[3]);
      // Neither custom boundary guarantees that a parent paragraph uses the
      // children's numbering reference, so each child run needs its own reset.
      expect(childIds[0]).not.toBe(childIds[2]);
    },
  );

  it("should keep concurrent exports' numbering definitions independent", async ({
    partialBlocksToBlocksForTesting,
  }) => {
    const exporter = new DOCXExporter(schema, docxDefaultSchemaMappings);
    const documents = (["bulletListItem", "numberedListItem"] as const).map(
      (type) =>
        partialBlocksToBlocksForTesting(schema, [{ type, content: "item" }]),
    );
    async function numberingXml(doc: Document) {
      const entries = await new ZipReader(
        new BlobReader(await Packer.toBlob(doc)),
      ).getEntries();
      return getZIPEntryContent(entries, "word/numbering.xml");
    }
    const expected = [];
    for (const blocks of documents) {
      expected.push(
        await numberingXml(
          await exporter.toDocxJsDocument(blocks, xmlOnlyOptions),
        ),
      );
    }
    const concurrent = await Promise.all(
      documents.map((blocks) =>
        exporter.toDocxJsDocument(blocks, xmlOnlyOptions),
      ),
    );
    expect(await Promise.all(concurrent.map(numberingXml))).toEqual(expected);
  });

  it.for(["bulletListItem", "numberedListItem"] as const)(
    "should keep mixed descendants in the %s parent's numbering instance",
    async (type, { partialBlocksToBlocksForTesting }) => {
      const childType =
        type === "bulletListItem" ? "numberedListItem" : "bulletListItem";
      const exporter = new DOCXExporter(schema, docxDefaultSchemaMappings);
      const blocks = partialBlocksToBlocksForTesting(schema, [
        {
          type,
          content: "parent one",
          children: [
            {
              type: childType,
              content: "child one",
              children: [{ type, content: "grandchild" }],
            },
            { type: childType, content: "child two" },
          ],
        },
        {
          type,
          content: "parent two",
          children: [{ type: childType, content: "restarted child" }],
        },
        { type: "paragraph", content: "break" },
        { type, content: "separate list" },
      ]);
      // Reusing an exporter must not retain a previous document's definitions.
      for (let attempt = 0; attempt < 2; attempt++) {
        const doc = await exporter.toDocxJsDocument(blocks, xmlOnlyOptions);
        const entries = await new ZipReader(
          new BlobReader(await Packer.toBlob(doc)),
        ).getEntries();
        const xml = await getZIPEntryContent(entries, "word/document.xml");
        const ids = [...xml.matchAll(/<w:numId w:val="(\d+)"\/>/g)].map(
          (match) => match[1],
        );
        expect(ids).toHaveLength(7);
        expect(
          [...xml.matchAll(/<w:ilvl w:val="(\d+)"\/>/g)].map((match) =>
            Number(match[1]),
          ),
        ).toEqual([0, 1, 2, 1, 0, 1, 0]);
        expect(new Set(ids.slice(0, 6)).size).toBe(1);
        expect(ids[6]).not.toBe(ids[0]);
        const numbering = await getZIPEntryContent(
          entries,
          "word/numbering.xml",
        );
        const concrete = [
          ...numbering.matchAll(/<w:num w:numId="(\d+)">([\s\S]*?)<\/w:num>/g),
        ].find((match) => match[1] === ids[0]);
        const abstractId = concrete?.[2].match(
          /<w:abstractNumId w:val="(\d+)"/,
        )?.[1];
        const abstract = [
          ...numbering.matchAll(
            /<w:abstractNum\b[^>]*w:abstractNumId="(\d+)"[^>]*>([\s\S]*?)<\/w:abstractNum>/g,
          ),
        ].find((match) => match[1] === abstractId);
        const levels = [
          ...(abstract?.[2] ?? "").matchAll(
            /<w:lvl\b[^>]*w:ilvl="(\d+)"[^>]*>([\s\S]*?)<\/w:lvl>/g,
          ),
        ];
        expect(
          levels.slice(0, 3).map((level) => ({
            format: level[2].match(/<w:numFmt w:val="([^"]+)"/)?.[1],
            text: level[2].match(/<w:lvlText w:val="([^"]+)"/)?.[1],
          })),
        ).toEqual(
          type === "bulletListItem"
            ? [
                { format: "bullet", text: "•" },
                { format: "decimal", text: "%2." },
                { format: "bullet", text: "▪" },
              ]
            : [
                { format: "decimal", text: "%1." },
                { format: "bullet", text: "○" },
                { format: "decimal", text: "%3." },
              ],
        );
      }
    },
  );

  it("should isolate incompatible child runs without restarting their parent", async ({
    partialBlocksToBlocksForTesting,
  }) => {
    const exporter = new DOCXExporter(schema, docxDefaultSchemaMappings);
    const doc = await exporter.toDocxJsDocument(
      partialBlocksToBlocksForTesting(schema, [
        {
          type: "numberedListItem",
          content: "parent one",
          children: [
            { type: "bulletListItem", content: "bullet one" },
            { type: "bulletListItem", content: "bullet two" },
            { type: "paragraph", content: "break" },
            { type: "bulletListItem", content: "restarted bullet" },
            { type: "numberedListItem", content: "switched number" },
            { type: "bulletListItem", content: "switched back bullet" },
          ],
        },
        {
          type: "numberedListItem",
          content: "parent two",
          children: [
            { type: "numberedListItem", content: "incompatible child one" },
            { type: "numberedListItem", content: "incompatible child two" },
          ],
        },
        {
          type: "numberedListItem",
          content: "parent three",
          children: [{ type: "bulletListItem", content: "compatible child" }],
        },
      ]),
      xmlOnlyOptions,
    );
    const entries = await new ZipReader(
      new BlobReader(await Packer.toBlob(doc)),
    ).getEntries();
    const xml = await getZIPEntryContent(entries, "word/document.xml");
    const ids = [...xml.matchAll(/<w:numId w:val="(\d+)"\/>/g)].map(
      (match) => match[1],
    );
    expect(ids).toHaveLength(11);
    expect([ids[1], ids[2], ids[6], ids[9], ids[10]]).toEqual(
      Array(5).fill(ids[0]),
    );
    expect(ids[7]).toBe(ids[8]);
    expect(new Set([ids[0], ids[3], ids[4], ids[5], ids[7]]).size).toBe(5);
    const numbering = await getZIPEntryContent(entries, "word/numbering.xml");
    const definitions = new Map(
      [
        ...numbering.matchAll(
          /<w:abstractNum\b[^>]*w:abstractNumId="(\d+)"[^>]*>([\s\S]*?)<\/w:abstractNum>/g,
        ),
      ].map((match) => [match[1], match[2]]),
    );
    const instances = new Map(
      [
        ...numbering.matchAll(/<w:num w:numId="(\d+)">([\s\S]*?)<\/w:num>/g),
      ].map((match) => [
        match[1],
        match[2].match(/<w:abstractNumId w:val="(\d+)"/)?.[1],
      ]),
    );
    const formats = ids.map((id) => {
      const definition = definitions.get(instances.get(id) ?? "") ?? "";
      return [
        ...definition.matchAll(
          /<w:lvl\b[^>]*w:ilvl="1"[^>]*>([\s\S]*?)<\/w:lvl>/g,
        ),
      ][0]?.[1].match(/<w:numFmt w:val="([^"]+)"/)?.[1];
    });
    expect([
      formats[1],
      formats[3],
      formats[4],
      formats[5],
      formats[7],
      formats[10],
    ]).toEqual(["bullet", "bullet", "decimal", "bullet", "decimal", "bullet"]);
  });

  it(
    "should give each list its own numbering instance",
    { timeout: 10000 },
    async ({ testResolveFileUrl, partialBlocksToBlocksForTesting }) => {
      // Two separate numbered lists split by a paragraph, then a bullet list.
      // Each is a distinct list and must not continue the previous one, so each
      // needs its own `w:numId`. A nested item stays part of its parent list.
      const blocks: PartialBlock<
        typeof schema.blockSchema,
        typeof schema.inlineContentSchema,
        typeof schema.styleSchema
      >[] = [
        {
          type: "numberedListItem",
          content: "list one item one",
          children: [{ type: "numberedListItem", content: "nested" }],
        },
        { type: "numberedListItem", content: "list one item two" },
        { type: "paragraph", content: "a paragraph breaks the list" },
        { type: "numberedListItem", content: "list two item one" },
        { type: "numberedListItem", content: "list two item two" },
        { type: "bulletListItem", content: "a bullet list" },
      ];

      const exporter = new DOCXExporter(schema, docxDefaultSchemaMappings, {
        resolveFileUrl: testResolveFileUrl,
      });

      const doc = await exporter.toDocxJsDocument(
        partialBlocksToBlocksForTesting(schema, blocks),
        { ...xmlOnlyOptions, locale: "en-US" },
      );

      const documentXml = await getZIPEntryContent(
        await new ZipReader(
          new BlobReader(await Packer.toBlob(doc)),
        ).getEntries(),
        "word/document.xml",
      );

      // Paragraphs appear in document order: list-one item one, its nested
      // child, list-one item two, list-two item one, list-two item two, bullet.
      const numIds = [
        ...documentXml.matchAll(/<w:numId w:val="(\d+)"\/>/g),
      ].map((match) => Number(match[1]));

      expect(numIds).toHaveLength(6);
      const [listOneA, listOneNested, listOneB, listTwoA, listTwoB, bullet] =
        numIds;

      // Items in the same list at the same level share one numId, so the list
      // numbers continuously (1, 2) instead of restarting per item.
      expect(listOneB).toBe(listOneA);
      expect(listTwoB).toBe(listTwoA);

      // Nested levels share the parent instance; OOXML restarts a deeper
      // level when its parent level occurs, without continuing the parent's count.
      expect(listOneNested).toBe(listOneA);

      // Separate lists get separate numIds so they don't continue each other -
      // this is the actual bug (#2225): before the fix every numbered list
      // shared one numId and the second list continued 3, 4, ... instead of 1, 2.
      expect(listTwoA).not.toBe(listOneA);
      expect(listOneNested).not.toBe(listTwoA);

      // The bullet list is distinct from every numbered list too.
      expect(bullet).not.toBe(listOneA);
      expect(bullet).not.toBe(listTwoA);
      expect(bullet).not.toBe(listOneNested);
    },
  );

  it(
    "should start each numbered list at its start number",
    { timeout: 10000 },
    async ({ testResolveFileUrl, partialBlocksToBlocksForTesting }) => {
      // Like in the editor, the first item of a list sets the number it starts
      // at; a start number on a later item is ignored. Two lists that start at
      // the same number each start there, and so does each nested list, also
      // when another nested list in the same list starts elsewhere.
      const blocks: PartialBlock<
        typeof schema.blockSchema,
        typeof schema.inlineContentSchema,
        typeof schema.styleSchema
      >[] = [
        {
          type: "numberedListItem",
          content: "five",
          props: { start: 5 },
          children: [
            { type: "numberedListItem", content: "ten", props: { start: 10 } },
            { type: "numberedListItem", content: "eleven" },
          ],
        },
        {
          type: "numberedListItem",
          content: "six",
          children: [{ type: "numberedListItem", content: "nested one" }],
        },
        {
          type: "numberedListItem",
          content: "seven",
          props: { start: 2 },
          children: [
            {
              type: "numberedListItem",
              content: "ten again",
              props: { start: 10 },
            },
          ],
        },
        { type: "paragraph", content: "a paragraph breaks the list" },
        { type: "numberedListItem", content: "three", props: { start: 3 } },
        { type: "numberedListItem", content: "four" },
        { type: "paragraph", content: "a paragraph breaks the list" },
        { type: "numberedListItem", content: "one" },
        { type: "paragraph", content: "a paragraph breaks the list" },
        {
          type: "numberedListItem",
          content: "five again",
          props: { start: 5 },
        },
        { type: "numberedListItem", content: "six again" },
        { type: "paragraph", content: "a paragraph breaks the list" },
        { type: "numberedListItem", content: "zero", props: { start: 0 } },
        { type: "numberedListItem", content: "two" },
      ];

      const exporter = new DOCXExporter(schema, docxDefaultSchemaMappings, {
        resolveFileUrl: testResolveFileUrl,
      });

      const doc = await exporter.toDocxJsDocument(
        partialBlocksToBlocksForTesting(schema, blocks),
        { ...xmlOnlyOptions, locale: "en-US" },
      );

      const entries = await new ZipReader(
        new BlobReader(await Packer.toBlob(doc)),
      ).getEntries();

      expect(
        renderListNumbers(
          await getZIPEntryContent(entries, "word/document.xml"),
          await getZIPEntryContent(entries, "word/numbering.xml"),
        ),
      ).toEqual([
        "5. five",
        "10. ten",
        "11. eleven",
        "6. six",
        "1. nested one",
        "7. seven",
        "10. ten again",
        "3. three",
        "4. four",
        "1. one",
        "5. five again",
        "6. six again",
        "1. zero",
        "2. two",
      ]);
    },
  );

  async function exportAndGetStylesEntries(blocks: Block[], locale?: string) {
    const exporter = new DOCXExporter(schema, docxDefaultSchemaMappings);
    const doc = await exporter.toDocxJsDocument(blocks, {
      ...xmlOnlyOptions,
      locale,
    });
    return new ZipReader(new BlobReader(await Packer.toBlob(doc))).getEntries();
  }

  it(
    "should export file links with the configured dictionary",
    { timeout: 10000 },
    async ({ partialBlocksToBlocksForTesting }) => {
      // Exporter strings are never hardcoded - the file link text comes
      // from the `exporter` section of the configured dictionary (English
      // when not configured).
      const exporter = new DOCXExporter(schema, docxDefaultSchemaMappings, {
        dictionary: de,
      });
      const doc = await exporter.toDocxJsDocument(
        partialBlocksToBlocksForTesting(schema, [
          { type: "video", props: { url: "https://example.com/video.webm" } },
          { type: "audio", props: { url: "https://example.com/audio.mp3" } },
        ]),
        { ...xmlOnlyOptions, locale: "de-DE" },
      );

      const zip = new ZipReader(new BlobReader(await Packer.toBlob(doc)));
      const documentXML = await getZIPEntryContent(
        await zip.getEntries(),
        "word/document.xml",
      );

      expect(documentXML).toContain("Video öffnen");
      expect(documentXML).toContain("Audio öffnen");
      expect(documentXML).not.toContain("Open video file");
    },
  );

  it(
    "should export a document without w:lang when no locale is provided",
    { timeout: 10000 },
    async ({ partialBlocksToBlocksForTesting }) => {
      const entries = await exportAndGetStylesEntries(
        partialBlocksToBlocksForTesting(schema, [{ type: "paragraph" }]),
      );
      const styles = await getZIPEntryContent(entries, "word/styles.xml");

      expect(styles).not.toMatch(/<w:lang\b/);
      await expect(prettify(styles)).toMatchFileSnapshot(
        await stylesSnapshotPath("noLocale"),
      );
    },
  );

  it(
    "should export a document with w:lang when locale is provided",
    { timeout: 10000 },
    async ({ partialBlocksToBlocksForTesting }) => {
      const entries = await exportAndGetStylesEntries(
        partialBlocksToBlocksForTesting(schema, [{ type: "paragraph" }]),
        "fr-FR",
      );
      const styles = await getZIPEntryContent(entries, "word/styles.xml");

      expect(styles).toContain('<w:lang w:val="fr-FR"');
      await expect(prettify(styles)).toMatchFileSnapshot(
        await stylesSnapshotPath("withLocale"),
      );
    },
  );
});

let stylesSnapshotFile: Promise<string> | undefined;

async function detectStylesSnapshotFile() {
  // docx 9.14 adds Bibliography, TOC1-9 and LineNumber defaults. Keep full
  // reviewed snapshots for both default sets, rather than stripping styles or
  // making the locked 9.9 output adopt newer defaults. Probe a separate plain
  // Document, NOT the exporter output: losing a style in our export must fail,
  // not silently select a different baseline. Unreviewed XML changes still fail.
  const control = new Document({ sections: [{ children: [] }] });
  const entries = await new ZipReader(
    new BlobReader(await Packer.toBlob(control)),
  ).getEntries();
  const styles = await getZIPEntryContent(entries, "word/styles.xml");
  return styles.includes('w:styleId="TOC1"')
    ? "styles-docx-9.14.xml"
    : "styles.xml";
}

async function stylesSnapshotPath(
  scenario: "basic" | "noLocale" | "withLocale",
) {
  const file = await (stylesSnapshotFile ??= detectStylesSnapshotFile());
  return `__snapshots__/${scenario}/${file}`;
}

/**
 * Renders each numbered paragraph as Word numbers it: "<number>. <text>". A
 * paragraph continues the numbering of its list (`w:numId`) at its level
 * (`w:ilvl`), and restarts the list's deeper levels. A level starts at the
 * list's `w:startOverride` for that level, or else at the level's `w:start` in
 * the list's `w:abstractNum`.
 */
function renderListNumbers(documentXml: string, numberingXml: string) {
  function startNumber(numId: string, level: string) {
    const list = numberingXml.match(
      new RegExp(`<w:num\\b[^>]*w:numId="${numId}"[^>]*>([\\s\\S]*?)</w:num>`),
    )?.[1];
    if (list === undefined) {
      throw new Error(`numbering.xml has no list with w:numId ${numId}`);
    }
    const startOverride = list.match(
      new RegExp(
        `<w:lvlOverride w:ilvl="${level}">\\s*<w:startOverride w:val="(-?\\d+)"/>`,
      ),
    )?.[1];
    if (startOverride !== undefined) {
      return Number(startOverride);
    }
    const abstractNumId = list.match(/<w:abstractNumId w:val="(\d+)"\/>/)?.[1];
    const abstractList = numberingXml.match(
      new RegExp(
        `<w:abstractNum\\b[^>]*w:abstractNumId="${abstractNumId}"[^>]*>([\\s\\S]*?)</w:abstractNum>`,
      ),
    )?.[1];
    const start = abstractList
      ?.match(
        new RegExp(`<w:lvl\\b[^>]*w:ilvl="${level}"[^>]*>([\\s\\S]*?)</w:lvl>`),
      )?.[1]
      .match(/<w:start w:val="(-?\d+)"\/>/)?.[1];
    return start === undefined ? 1 : Number(start);
  }

  const lastNumbers = new Map<string, number>();
  const rendered: string[] = [];
  for (const [paragraph] of documentXml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)) {
    const numId = paragraph.match(/<w:numId w:val="(\d+)"\/>/)?.[1];
    if (numId === undefined) {
      continue;
    }
    const level = paragraph.match(/<w:ilvl w:val="(\d+)"\/>/)?.[1] ?? "0";
    for (const other of lastNumbers.keys()) {
      const [otherNumId, otherLevel] = other.split(":");
      if (otherNumId === numId && Number(otherLevel) > Number(level)) {
        lastNumbers.delete(other);
      }
    }
    const key = `${numId}:${level}`;
    const lastNumber = lastNumbers.get(key);
    const number =
      lastNumber === undefined ? startNumber(numId, level) : lastNumber + 1;
    lastNumbers.set(key, number);
    const text = [...paragraph.matchAll(/<w:t(?: [^>]*)?>(.*?)<\/w:t>/g)]
      .map((match) => match[1])
      .join("");
    rendered.push(`${number}. ${text}`);
  }
  return rendered;
}

function prettify(sourceXml: string) {
  let ret = xmlFormat(sourceXml);

  // replace random ids like r:id="rIdll8_ocxarmodcwrnsavfb"
  ret = ret.replace(/r:id="[a-zA-Z0-9_-]*"/g, 'r:id="FAKE-ID"');

  // Image relationship IDs are internal to docx and can change between releases.
  ret = ret.replace(/r:embed="[a-zA-Z0-9_-]*"/g, 'r:embed="FAKE-ID"');

  // docx 9.13 omits empty optional drawing metadata; it means the same as "".
  ret = ret.replace(/<wp:docPr\b[^>]*>/g, (tag) =>
    tag.replace(/ (?:descr|title)=""/g, ""),
  );

  // replace random ids like Id="rIdll8_ocxarmodcwrnsavfb"
  ret = ret.replace(/ Id="[a-zA-Z0-9_-]*"/g, ' Id="FAKE-ID"');

  // replace created date <dcterms:created xsi:type="dcterms:W3CDTF">...</dcterms:created>
  ret = ret.replace(
    /<dcterms:created xsi:type="dcterms:W3CDTF">[^<]*<\/dcterms:created>/g,
    '<dcterms:created xsi:type="dcterms:W3CDTF">FAKE-DATE</dcterms:created>',
  );

  // replace modified date <dcterms:modified xsi:type="dcterms:W3CDTF">...</dcterms:modified>
  ret = ret.replace(
    /<dcterms:modified xsi:type="dcterms:W3CDTF">[^<]*<\/dcterms:modified>/g,
    '<dcterms:modified xsi:type="dcterms:W3CDTF">FAKE-DATE</dcterms:modified>',
  );
  return ret;
}
