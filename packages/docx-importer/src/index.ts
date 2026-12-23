import type { PartialBlock } from "@blocknote/core";
import initWasm, { import_docx } from "@blocknote/docx-importer/pkg";

export type DocxImportResult =
  | { error?: undefined; blocks: PartialBlock[] }
  | { error: "invalid-docx" };

export type DocxImportOptions = {
  /** Override URL-relative WASM loading, e.g. with module bytes in Node. */
  wasm?: string | URL | Uint8Array;
};

let wasmReady: ReturnType<typeof initWasm> | undefined;

/** Convert a DOCX to default-schema BlockNote JSON without uploading it. */
export async function importDocx(
  input: Blob | Uint8Array,
  options: DocxImportOptions = {},
): Promise<DocxImportResult> {
  const bytes =
    input instanceof Uint8Array
      ? input
      : new Uint8Array(await input.arrayBuffer());

  wasmReady ??= initWasm(
    options.wasm === undefined ? undefined : { module_or_path: options.wasm },
  ).catch((error: unknown) => {
    wasmReady = undefined;
    throw error;
  });
  await wasmReady;

  const json = import_docx(bytes);
  if (json === undefined) {
    return { error: "invalid-docx" };
  }

  // The bytes come from the pinned DocSpec BlockNote writer.
  const blocks: PartialBlock[] = JSON.parse(new TextDecoder().decode(json));
  return { blocks };
}
