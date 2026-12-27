import {
  type ConversionResult,
  DocumentConverter,
  type DocumentFormat,
  type ExportedDocument,
  maxDocumentBytes,
} from "@blocknote/import-export";

export type Request = { format: DocumentFormat; input: File | string };
export type Response =
  | ConversionResult<string | ExportedDocument>
  | { error: "unavailable" };

let converter: DocumentConverter | undefined;

self.onmessage = async ({ data: { input, format } }: MessageEvent<Request>) => {
  let result: Response;
  try {
    if (
      typeof input !== "string" &&
      (!input.size || input.size > maxDocumentBytes)
    ) {
      result = { error: "invalid-input" };
    } else {
      converter ??= await DocumentConverter.create();
      result =
        typeof input === "string"
          ? converter.exportDocument(input, format)
          : converter.importDocument(await input.arrayBuffer(), format);
    }
  } catch (error) {
    console.error(error);
    converter = undefined;
    result = { error: "unavailable" };
  }
  self.postMessage(result, {
    transfer:
      !result.error && typeof result.value !== "string"
        ? [result.value.bytes.buffer]
        : [],
  });
};
