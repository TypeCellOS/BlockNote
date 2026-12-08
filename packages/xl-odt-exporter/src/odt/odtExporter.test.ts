import {
  BlockNoteSchema,
  createPageBreakBlockSpec,
  defaultBlockSpecs,
} from "@blocknote/core";
import { blockTable } from "@blocknote/core/blocks/block-table";
import { BlobReader, TextWriter, ZipReader } from "@zip.js/zip.js";
import { testDocument } from "../../../../tests/src/fixtures/exporters/testDocument.js";
import { describe, expect } from "vite-plus/test";
import { createElement } from "react";
import { odtDefaultSchemaMappings } from "./defaultSchema/index.js";
import { ODTExporter } from "./odtExporter.js";
import { ColumnBlock, ColumnListBlock } from "@blocknote/xl-multi-column";

describe("exporter", () => {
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
    async ({ testResolveFileUrl, testODTDocumentAgainstSnapshot }) => {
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
      await testODTDocumentAgainstSnapshot(odt, {
        styles: "__snapshots__/basic/styles.xml",
        content: "__snapshots__/basic/content.xml",
      });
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
