import { readFile } from "node:fs/promises";
import { beforeAll, expect, it } from "vite-plus/test";
import {
  type DocumentFormat,
  DocumentConverter,
  maxDocumentBytes,
} from "./index.js";

let converter: DocumentConverter;
beforeAll(async () => {
  const wasm = await readFile(
    new URL("../pkg/weavon_wasm.wasm", import.meta.url),
  );
  converter = await DocumentConverter.create(wasm);
});

it.for([
  ["docx", "docx"],
  ["notion", "md"],
  ["odt", "odt"],
  ["pdf", "pdf"],
  ["typst", "typ"],
] as const satisfies readonly [DocumentFormat, string][])(
  "exports and reimports %s using the built WASM",
  ([format, extension]) => {
    const exported = converter.exportDocument(
      "<h1>Conversion check</h1><p>Text with <strong>bold</strong>.</p>",
      format,
    );
    expect(exported.error).toBeUndefined();
    if (exported.error) {
      return;
    }

    expect(exported.value.extension).toBe(extension);
    if (format === "notion") {
      expect(new TextDecoder().decode(exported.value.bytes)).toBe(
        "# Conversion check\n\nText with **bold**.\n",
      );
    }

    const imported = converter.importDocument(exported.value.bytes, format);
    expect(imported).toMatchObject({
      value: expect.stringMatching(
        /Conversion check<\/h1>[\s\S]*<strong>bold<\/strong>/,
      ),
    });
  },
);

it("returns a conversion error for a malformed PDF", () => {
  expect(converter.importDocument(new Uint8Array([0]), "pdf")).toEqual({
    error: "conversion-failed",
  });
});

it.for(["你好", "こんにちは", "مرحبا", "😀", "&#x4F60;"])(
  "rejects PDF glyph substitution for %s",
  (text) => {
    expect(converter.exportDocument(`<p>${text}</p>`, "pdf").error).toBe(
      "unsupported-pdf-text",
    );
  },
);

it("preserves supported Unicode and literal question marks in PDFs", () => {
  const exported = converter.exportDocument("<p>Olá мир?</p>", "pdf");
  expect(exported.error).toBeUndefined();
  if (!exported.error) {
    expect(converter.importDocument(exported.value.bytes, "pdf")).toMatchObject(
      {
        value: expect.stringContaining("Olá мир?"),
      },
    );
  }
});

it("imports a Notion HTML page independently of the Markdown writer", () => {
  const page = new TextEncoder().encode(
    "<html><body><h1>你好</h1><p>Olá &amp; welcome</p></body></html>",
  );
  expect(converter.importDocument(page, "notion")).toMatchObject({
    value: expect.stringMatching(/你好<\/h1>[\s\S]*Olá &amp; welcome/),
  });
});

it("imports a Markdown page inside a Notion ZIP", () => {
  // Python zipfile, one entry: Project 0123456789abcdef0123456789abcdef.md
  const archive = Buffer.from(
    "UEsDBBQAAAAAAAAAIQB0fD0IGQAAABkAAAArAAAAUHJvamVjdCAwMTIzNDU2Nzg5YWJjZGVmMDEyMzQ1Njc4OWFiY2RlZi5tZCMgUHJvamVjdAoKTWVldGluZyBub3RlcwpQSwECFAMUAAAAAAAAACEAdHw9CBkAAAAZAAAAKwAAAAAAAAAAAAAAgAEAAAAAUHJvamVjdCAwMTIzNDU2Nzg5YWJjZGVmMDEyMzQ1Njc4OWFiY2RlZi5tZFBLBQYAAAAAAQABAFkAAABiAAAAAAA=",
    "base64",
  );
  expect(converter.importDocument(archive, "notion")).toMatchObject({
    value: expect.stringContaining("Meeting notes"),
  });
});

it("checks input limits in bytes before conversion", () => {
  expect(converter.importDocument(new ArrayBuffer(0), "pdf").error).toBe(
    "invalid-input",
  );
  expect(
    converter.importDocument(new ArrayBuffer(maxDocumentBytes + 1), "docx")
      .error,
  ).toBe("invalid-input");
  expect(
    converter.exportDocument("é".repeat(maxDocumentBytes / 2 + 1), "odt").error,
  ).toBe("invalid-input");
});
