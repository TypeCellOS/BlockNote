import { BlockNoteSchema } from "@blocknote/core";
import { BlobReader, ZipReader } from "@zip.js/zip.js";
import { describe, expect } from "vite-plus/test";
import { docxDefaultSchemaMappings } from "./defaultSchema/index.js";
import { DOCXExporter } from "./docxExporter.js";
import { readDocumentImages } from "./imageRelationships.testUtil.js";

const schema = BlockNoteSchema.create();
const options = { sectionOptions: {}, documentOptions: { fonts: [] } };
// Both sources are 24×12, with a red left half and transparent right half.
const webp = new Blob(
  [
    Uint8Array.from(
      atob("UklGRigAAABXRUJQVlA4TBsAAAAvF8ACEA8wGRM+I/Mf8BASEB74v1a3IKL/kQwA"),
      (char) => char.charCodeAt(0),
    ),
  ],
  { type: "image/webp" },
);
const svg = new Blob(
  [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 12"><rect width="12" height="12" fill="#e11923"/></svg>',
  ],
  { type: "image/svg+xml" },
);

async function readImages(docx: Blob) {
  const zip = new ZipReader(new BlobReader(docx));
  try {
    return await readDocumentImages(await zip.getEntries());
  } finally {
    await zip.close();
  }
}

describe("DOCX image formats in the browser", () => {
  it.for([
    { format: "WebP", source: webp },
    { format: "SVG fallback", source: svg },
  ])(
    "embeds $format as a PNG with the source dimensions and transparency",
    async ({ format, source }, { partialBlocksToBlocksForTesting }) => {
      const exporter = new DOCXExporter(schema, docxDefaultSchemaMappings, {
        resolveFileUrl: async () => source,
      });
      const docx = await exporter.toBlob(
        partialBlocksToBlocksForTesting(schema, [
          { type: "image", props: { url: "example", previewWidth: 96 } },
        ]),
        options,
      );
      const { images, relationships } = await readImages(docx);
      expect(relationships).toMatch(/Target="media\/[^"]+\.png"/);
      expect(images).toHaveLength(format === "WebP" ? 1 : 2);
      if (format === "SVG fallback") {
        expect(images[1]).toEqual(new Uint8Array(await svg.arrayBuffer()));
      }
      const png = Uint8Array.from(images[0]);
      expect([...png.slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
      const bitmap = await createImageBitmap(
        new Blob([png], { type: "image/png" }),
      );
      try {
        expect([bitmap.width, bitmap.height]).toEqual([24, 12]);
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const context = canvas.getContext("2d")!;
        context.drawImage(bitmap, 0, 0);
        expect([...context.getImageData(6, 6, 1, 1).data]).toEqual([
          225, 25, 35, 255,
        ]);
        expect(context.getImageData(18, 6, 1, 1).data[3]).toBe(0);
      } finally {
        bitmap.close();
      }
    },
  );

  it("links to a PNG whose header is intact but whose pixels cannot be decoded", async ({
    partialBlocksToBlocksForTesting,
  }) => {
    const url = "https://example.test/truncated.png";
    const header = Uint8Array.from(
      atob("iVBORw0KGgoAAAANSUhEUgAAABgAAAAMCAYAAAB4MH11"),
      (char) => char.charCodeAt(0),
    );
    const exporter = new DOCXExporter(schema, docxDefaultSchemaMappings, {
      resolveFileUrl: async () => new Blob([header], { type: "image/png" }),
    });
    const docx = await exporter.toBlob(
      partialBlocksToBlocksForTesting(schema, [
        { type: "image", props: { url, caption: "Caption" } },
      ]),
      options,
    );
    const {
      images,
      relationships,
      document: documentXml,
    } = await readImages(docx);
    expect(images).toEqual([]);
    expect(relationships).toContain(`Target="${url}" TargetMode="External"`);
    expect(documentXml).toContain(">Caption</w:t>");
  });

  it("bounds the SVG fallback raster without shrinking the vector or its layout", async ({
    partialBlocksToBlocksForTesting,
  }) => {
    const largeSvg = new Blob(
      [
        '<svg xmlns="http://www.w3.org/2000/svg" width="8192" height="16"><rect width="8192" height="16" fill="#e11923"/></svg>',
      ],
      { type: "image/svg+xml" },
    );
    const exporter = new DOCXExporter(schema, docxDefaultSchemaMappings, {
      resolveFileUrl: async () => largeSvg,
    });
    const docx = await exporter.toBlob(
      partialBlocksToBlocksForTesting(schema, [
        { type: "image", props: { url: "large.svg", previewWidth: 1024 } },
      ]),
      options,
    );
    const { images, document: documentXml } = await readImages(docx);
    expect(images[1]).toEqual(new Uint8Array(await largeSvg.arrayBuffer()));
    expect(documentXml).toContain('<wp:extent cx="9753600" cy="19050"');
    const png = new Blob([Uint8Array.from(images[0])], { type: "image/png" });
    const bitmap = await createImageBitmap(png);
    try {
      expect([bitmap.width, bitmap.height]).toEqual([4096, 8]);
    } finally {
      bitmap.close();
    }
  });
});
