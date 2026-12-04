# BlockNote DOCX importer

`@blocknote/docx-importer` converts Word documents to default-schema BlockNote JSON. It uses [DocSpec](https://github.com/docspec/docspec)'s DOCX reader and BlockNote writer compiled to WebAssembly.

```ts
import { importDocx } from "@blocknote/docx-importer";

const result = await importDocx(file);
if (result.error === undefined) {
  editor.replaceBlocks(
    editor.document,
    result.blocks.length ? result.blocks : [{ type: "paragraph" }],
  );
}
```

`importDocx` accepts a `File`, `Blob`, or `Uint8Array`. It initializes the packaged WASM on first use; set `{ wasm }` to supply a URL or bytes in environments without URL-relative loading. Invalid or unsupported documents return `invalid-docx`. File reads and WASM initialization can reject separately.

Conversion is local. This binding holds the input and output in memory and converts synchronously within WASM, so consider calling it from a worker for large documents. Import preserves supported document structure and formatting rather than Word page layout. DocSpec 1.21.11 recognizes Word's `heading 2` style name, but a document generator that names it `Heading 2` (such as `docx`) produces a paragraph on import. See DocSpec's [DOCX reader](https://github.com/docspec/docspec/tree/v1.21.11/crates/docspec-docx-reader) and [BlockNote writer](https://github.com/docspec/docspec/tree/v1.21.11/crates/docspec-blocknote-writer) for format coverage.

From a workspace checkout with Rustup installed, run `vp run --filter @blocknote/docx-importer... build` to generate the WASM and build the package. Run `vp run dev` and open **Interoperability → Importing Word documents** in the playground to try the importer.
