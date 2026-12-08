import {
  BlockNoteSchema,
  createPageBreakBlockSpec,
  defaultBlockSpecs,
} from "@blocknote/core";
import { blockTable } from "@blocknote/core/blocks/block-table";
import { testDocument } from "../../../../tests/src/fixtures/exporters/testDocument.js";
import { unreadableFontBlob } from "../../../../tests/src/fixtures/exporters/unreadableFont.js";
import { describe, expect } from "vite-plus/test";
import { createElement } from "react";
import { odtDefaultSchemaMappings } from "./defaultSchema/index.js";
import { ODTExporter } from "./odtExporter.js";
import { ColumnBlock, ColumnListBlock } from "@blocknote/xl-multi-column";
import {
  BlobReader,
  type Entry,
  TextWriter,
  Uint8ArrayWriter,
  ZipReader,
} from "@zip.js/zip.js";
import { readFileSync } from "node:fs";

const defaultSchema = BlockNoteSchema.create();

function getFile(entries: Entry[], name: string) {
  const entry = entries.find((entry) => entry.filename === name);
  if (!entry || entry.directory) {
    throw new Error(`Missing ODT entry: ${name}`);
  }
  return entry;
}

function getFontPaths(entries: Entry[]) {
  return entries
    .filter((entry) => !entry.directory && entry.filename.startsWith("Fonts/"))
    .map((entry) => entry.filename);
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
    const exporter = new ODTExporter(defaultSchema, odtDefaultSchemaMappings, {
      fonts: [{ name: "Geist Mono", regular }],
    });
    await expect(exporter.toODTDocument([])).rejects.toThrow(
      "Invalid TrueType table directory.",
    );
  });

  it("identifies an unreadable face in the export error", async () => {
    const regular = await unreadableFontBlob();
    const exporter = new ODTExporter(defaultSchema, odtDefaultSchemaMappings, {
      fonts: [{ name: "Marianne", regular }],
    });
    await expect(exporter.toODTDocument([])).rejects.toMatchObject({
      name: "FontEmbeddingError",
      family: "Marianne",
      face: "regular",
      message: expect.stringContaining("Could not read the font file."),
    });
  });

  it("rejects duplicate custom font families before reading their faces", async () => {
    const font = { name: "Marianne", regular: new Blob([]) };
    const exporter = new ODTExporter(defaultSchema, odtDefaultSchemaMappings, {
      fonts: [font, font],
    });
    await expect(exporter.toODTDocument([])).rejects.toThrow(
      'duplicate font family "Marianne"',
    );
  });

  it("uses the configured monospace family for inline code and code blocks", async ({
    partialBlocksToBlocksForTesting,
  }) => {
    const exporter = new ODTExporter(defaultSchema, odtDefaultSchemaMappings, {
      monoFontFamily: "Code & Mono",
      fonts: [],
    });
    const blob = await exporter.toODTDocument(
      partialBlocksToBlocksForTesting(defaultSchema, [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "inline code", styles: { code: true } },
          ],
        },
        { type: "codeBlock", content: "block code" },
      ]),
    );
    const zip = new ZipReader(new BlobReader(blob));
    try {
      const entries = await zip.getEntries();
      const content = await getFile(entries, "content.xml").getData(
        new TextWriter(),
      );
      const styles = await getFile(entries, "styles.xml").getData(
        new TextWriter(),
      );
      expect(content).toMatch(
        /<style:text-properties style:font-name="Code &amp; Mono"/,
      );
      expect(content).toContain(
        '<text:p text:style-name="Codeblock">block code',
      );
      expect(styles).toMatch(
        /<style:style style:name="Codeblock"[\s\S]*?<style:text-properties[^>]*style:font-name="Code &amp; Mono"/,
      );
      expect(getFontPaths(entries)).toEqual([]);
    } finally {
      await zip.close();
    }
  });

  it("fails export when a supplied face is a webfont", async () => {
    const exporter = new ODTExporter(defaultSchema, odtDefaultSchemaMappings, {
      fonts: [
        { name: "Marianne", regular: new Blob(["wOFF"], { type: "font/ttf" }) },
      ],
    });
    await expect(exporter.toODTDocument([])).rejects.toMatchObject({
      name: "FontEmbeddingError",
      message: expect.stringContaining("Marianne regular: WOFF"),
    });
  });

  it.for(["stock", "replacement simple table"] as const)(
    "packs rich cells with native header bands and configured block content (%s)",
    async (mapping, { setupEditor }) => {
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
                                        type: "paragraph",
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
              ],
            },
          },
        ],
      });
      const exporter = new ODTExporter(schema, {
        ...odtDefaultSchemaMappings,
        blockMapping: {
          ...odtDefaultSchemaMappings.blockMapping,
          ...(mapping === "replacement simple table"
            ? {
                table: () => createElement("text:p", null, "Replacement table"),
              }
            : {}),
          quote: (block, exporter) =>
            createElement(
              "text:p",
              null,
              "Mapped: ",
              exporter.transformInlineContent(block.content),
            ),
        },
      });
      const blob = await exporter.toODTDocument(editor.document);
      const zip = new ZipReader(new BlobReader(blob));
      const entries = await zip.getEntries();
      const entry = entries.find((entry) => entry.filename === "content.xml");
      if (!entry || entry.directory) {
        throw new Error("Missing ODT content.xml");
      }
      const xml = await entry.getData(new TextWriter());
      await zip.close();

      // The editor treats the two columns spanned by the corner cell as headers.
      expect(xml).toMatch(
        /<table:table-header-columns>(<table:table-column [^>]*><\/table:table-column>){2}<\/table:table-header-columns>/,
      );
      expect(xml).toMatch(
        /<table:table-header-rows><table:table-row><table:table-cell[^>]*table:number-columns-spanned="2" table:number-rows-spanned="2">/,
      );
      expect(xml).toContain('style:column-width="67.5pt"');
      const nestedWidthStyle = xml.match(
        /<style:style style:name="([^"]+)" style:family="table-column"><style:table-column-properties style:column-width="78.2pt"/,
      )?.[1];
      expect(nestedWidthStyle).toBeDefined();
      expect(
        xml.split(`table:table-column table:style-name="${nestedWidthStyle}"`)
          .length - 1,
      ).toBe(mapping === "stock" ? 2 : 1);
      expect(xml).toContain('fo:background-color="#f0e8cb"');
      const headingStyle = xml.match(
        /<text:p text:style-name="([^"]+)">Heading<\/text:p>/,
      )?.[1];
      expect(headingStyle).toBeDefined();
      expect(xml).toMatch(
        new RegExp(
          `style:name="${headingStyle}"[^>]*><style:paragraph-properties fo:text-align="center"[^>]*>[^]*?<style:text-properties fo:color="[^"]+" fo:font-weight="bold"`,
        ),
      );
      expect(xml).toMatch(
        /text:continue-numbering="false"><text:list-item text:start-value="5">[^]*?Five[^]*?text:continue-numbering="true">[^]*?Six/,
      );
      expect(xml).toMatch(
        /<\/table:table-header-rows><table:table-row>(<table:covered-table-cell><\/table:covered-table-cell>){2}<table:table-cell[^>]*><text:list[^>]*text:continue-numbering="false">[^]*?One/,
      );
      expect(xml).toContain("Mapped: ");
      expect(xml).toContain("Custom quote");
      expect(xml).toContain("Nested rich");
      expect(xml).toContain(
        mapping === "stock" ? "Nested simple" : "Replacement table",
      );
    },
  );

  it(
    "should export a document",
    { timeout: 10000 },
    async ({
      onTestFinished,
      testResolveFileUrl,
      testODTDocumentAgainstSnapshot,
    }) => {
      const exporter = new ODTExporter(
        BlockNoteSchema.create({
          blockSpecs: {
            ...defaultBlockSpecs,
            pageBreak: createPageBreakBlockSpec(),
            column: ColumnBlock,
            columnList: ColumnListBlock,
          },
        }),
        odtDefaultSchemaMappings,
        { resolveFileUrl: testResolveFileUrl },
      );
      const odt = await exporter.toODTDocument(testDocument);
      const zip = new ZipReader(new BlobReader(odt));
      onTestFinished(() => zip.close());
      expect(getFontPaths(await zip.getEntries()).sort()).toEqual([
        "Fonts/GeistMono-Regular.ttf",
        "Fonts/Inter_18pt-Bold.ttf",
        "Fonts/Inter_18pt-BoldItalic.ttf",
        "Fonts/Inter_18pt-Italic.ttf",
        "Fonts/Inter_18pt-Regular.ttf",
      ]);
      await testODTDocumentAgainstSnapshot(odt, {
        styles: "__snapshots__/basic/styles.xml",
        content: "__snapshots__/basic/content.xml",
      });
    },
  );

  it.each(["blob", "arrayBuffer", "uint8Array"] as const)(
    "selects families and embeds only the replacement faces supplied as %s",
    async (source) => {
      const geist = new Uint8Array(
        readFileSync(
          new URL(
            "../../../../shared/assets/fonts/GeistMono-Regular.ttf",
            import.meta.url,
          ),
        ),
      );
      const exporter = new ODTExporter(
        defaultSchema,
        odtDefaultSchemaMappings,
        {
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
        },
      );
      const zip = new ZipReader(
        new BlobReader(await exporter.toODTDocument([])),
      );
      try {
        const entries = await zip.getEntries();
        const styles = await getFile(entries, "styles.xml").getData(
          new TextWriter(),
        );
        const content = await getFile(entries, "content.xml").getData(
          new TextWriter(),
        );
        const manifest = await getFile(
          entries,
          "META-INF/manifest.xml",
        ).getData(new TextWriter());
        const fontPath = "Fonts/blocknote-0-regular.ttf";
        expect(styles).toContain('style:font-name="Geist Mono"');
        expect(styles).toContain('style:font-name="Code &amp; Mono"');
        for (const xml of [styles, content]) {
          expect(xml).toContain(
            'style:name="Code &amp; Mono" svg:font-family="Code &amp; Mono"',
          );
          expect(xml).toContain(`xlink:href="${fontPath}"`);
        }
        expect(manifest).toContain(`manifest:full-path="${fontPath}"`);
        expect(
          await getFile(entries, fontPath).getData(new Uint8ArrayWriter()),
        ).toEqual(geist);
        expect(getFontPaths(entries)).toEqual([fontPath]);
      } finally {
        await zip.close();
      }
    },
  );

  it("passes raw block and inline mapping results to custom mappings", async ({
    partialBlocksToBlocksForTesting,
  }) => {
    const schema = BlockNoteSchema.create();
    const child = createElement("text:p", null, "visible child");
    const parent = createElement("text:section");
    const exporter = new ODTExporter(schema, {
      ...odtDefaultSchemaMappings,
      blockMapping: {
        ...odtDefaultSchemaMappings.blockMapping,
        paragraph: {
          withChildren: (block, exporter, _level, _number, children) => {
            expect(children).toEqual([null, child]);
            expect(exporter.transformInlineContent(block.content)).toEqual([
              "raw link",
            ]);
            return parent;
          },
        },
        quote: () => child,
        image: () => null,
      },
      inlineContentMapping: {
        ...odtDefaultSchemaMappings.inlineContentMapping,
        link: () => "raw link",
      },
    });
    const blocks = partialBlocksToBlocksForTesting(schema, [
      {
        type: "paragraph",
        content: [
          {
            type: "link",
            href: "https://example.com",
            content: [{ type: "text", text: "link", styles: {} }],
          },
        ],
        children: [{ type: "image" }, { type: "quote" }],
      },
    ]);

    expect(await exporter.transformBlocks(blocks)).toEqual([parent]);
  });

  it("deduplicates identical automatic styles", ({ testResolveFileUrl }) => {
    const exporter = new ODTExporter(
      BlockNoteSchema.create({
        blockSpecs: {
          ...defaultBlockSpecs,
          pageBreak: createPageBreakBlockSpec(),
        },
      }),
      odtDefaultSchemaMappings,
      { resolveFileUrl: testResolveFileUrl },
    );

    const italic = (name: string) =>
      createElement(
        "style:style",
        { "style:family": "text", "style:name": name },
        createElement("style:text-properties", { "fo:font-style": "italic" }),
      );
    const bold = (name: string) =>
      createElement(
        "style:style",
        { "style:family": "text", "style:name": name },
        createElement("style:text-properties", { "fo:font-weight": "bold" }),
      );

    expect(exporter.registerStyle(italic)).toBe(exporter.registerStyle(italic));
    expect(exporter.registerStyle(italic)).not.toBe(
      exporter.registerStyle(bold),
    );
  });
});
