# BlockNote Import and Export

`@blocknote/import-export` builds [Weavon v0.3.1](https://github.com/weavon/weavon/tree/0ce19776ae9622901799575d434fa10d1dd47cd8) to WebAssembly. It converts between HTML and PDF, DOCX, Typst, ODT, or Notion, with no conversion server.

| Format       | Import                                  | Export                                                                                                             |
| ------------ | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| PDF          | Text-based `.pdf`; no OCR               | `.pdf`                                                                                                             |
| Word         | `.docx`                                 | `.docx`                                                                                                            |
| Typst        | `.typ` markup                           | `.typ` markup                                                                                                      |
| OpenDocument | `.odt`                                  | `.odt`                                                                                                             |
| Notion       | Notion `.zip`, `.md`, or `.html` export | `.md` for [Notion’s Text & Markdown import](https://www.notion.com/help/import-data-into-notion#text-and-markdown) |

The converter works with document content; layout, embedded media, and Notion workspace features may not carry over. The Notion export uses standard Markdown for a single page.

PDF export returns `{ error: "unsupported-pdf-text" }` when the embedded engine reports missing glyphs or unsupported script shaping. Offer another format such as DOCX or ODT in that case.

```ts
import { DocumentConverter } from "@blocknote/import-export";

const converter = await DocumentConverter.create();
const imported = converter.importDocument(await file.arrayBuffer(), "docx");
if (!imported.error) {
  const blocks = editor.tryParseHTMLToBlocks(sanitize(imported.value));
  editor.replaceBlocks(editor.document, blocks);
}

const exported = converter.exportDocument(
  editor.blocksToHTMLLossy(editor.document),
  "odt",
);
if (!exported.error) {
  const { bytes, mediaType } = exported.value;
  const blob = new Blob([bytes], { type: mediaType });
  // Create a download with the blob.
}
```

`sanitize` is your HTML sanitizer. Treat imported HTML as untrusted. Conversions are synchronous after initialization; use a Web Worker for larger documents in the browser. In Node.js, pass the bytes of `@blocknote/import-export/wasm` to `DocumentConverter.create()` instead of using the default browser URL.

## Building from source

The build patches Weavon’s WASM adapter to turn native PDF text diagnostics into conversion failures. The upstream JavaScript log omits these diagnostics. When upgrading Weavon, check whether this patch is still needed and run the Unicode regression tests.

Run `vp run --filter @blocknote/import-export build` from the repository root. The build downloads and verifies the pinned upstream source, builds with its Cargo lockfile, and writes the generated module and matching JavaScript bindings to `pkg/`. A local source build requires `rustup` and `tar`; rustup installs the pinned Rust toolchain and WASM target. `vp run --filter @blocknote/import-export build:wasm` builds just the WASM and bindings.
