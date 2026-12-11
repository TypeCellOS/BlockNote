import { readFileSync } from "node:fs";
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import { expect, it } from "vite-plus/test";
import { importDocx } from "./index.js";

const wasm = readFileSync(
  new URL("../pkg/blocknote_docspec_wasm_bg.wasm", import.meta.url),
);

it("imports a Word heading and formatted text as BlockNote blocks", async () => {
  const docx = await Packer.toBlob(
    new Document({
      styles: {
        default: { heading2: { name: "heading 2" } },
      },
      sections: [
        {
          children: [
            new Paragraph({ heading: HeadingLevel.HEADING_2, text: "Report" }),
            new Paragraph({
              children: [new TextRun({ text: "Résumé", bold: true })],
            }),
          ],
        },
      ],
    }),
  );

  expect(await importDocx(docx, { wasm })).toEqual({
    blocks: [
      expect.objectContaining({ type: "heading", props: { level: 2 } }),
      expect.objectContaining({
        type: "paragraph",
        content: [{ type: "text", text: "Résumé", styles: { bold: true } }],
      }),
    ],
  });
});

it("reports an invalid DOCX as an import failure", async () => {
  const bytes = new TextEncoder().encode("not a Word document");

  expect(await importDocx(bytes, { wasm })).toEqual({ error: "invalid-docx" });
});
