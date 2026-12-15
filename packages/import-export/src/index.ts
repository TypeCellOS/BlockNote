import {
  bundledWasmUrl,
  createWeavon,
  MAX_INPUT_BYTES,
  ResultCode,
  WeavonError,
  type WeavonWasm,
} from "../pkg/index.mjs";

export const documentFormats = {
  pdf: {
    name: "PDF",
    extensions: ".pdf",
    extension: "pdf",
    mediaType: "application/pdf",
  },
  docx: {
    name: "Word (DOCX)",
    extensions: ".docx",
    extension: "docx",
    mediaType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  },
  typst: {
    name: "Typst",
    extensions: ".typ",
    extension: "typ",
    mediaType: "text/plain;charset=utf-8",
  },
  odt: {
    name: "OpenDocument (ODT)",
    extensions: ".odt",
    extension: "odt",
    mediaType: "application/vnd.oasis.opendocument.text",
  },
  notion: {
    name: "Notion",
    extensions: ".zip,.md,.markdown,.html,.htm",
    extension: "md",
    mediaType: "text/markdown;charset=utf-8",
  },
} as const;

export type DocumentFormat = keyof typeof documentFormats;
export const maxDocumentBytes = MAX_INPUT_BYTES;

export type ConversionError =
  | "invalid-input"
  | "conversion-failed"
  | "unsupported-pdf-text";

export type ConversionResult<T> =
  | { error?: undefined; value: T }
  | { error: ConversionError };

export type ExportedDocument = {
  bytes: Uint8Array<ArrayBuffer>;
  extension: string;
  mediaType: string;
};

/** Converts to and from HTML, which BlockNote can parse and serialize. */
export class DocumentConverter {
  private constructor(private readonly weavon: WeavonWasm) {}

  /** Omit the source in a browser to load the WASM shipped with this package. */
  static async create(
    wasm?: ArrayBuffer | Uint8Array,
  ): Promise<DocumentConverter> {
    return new DocumentConverter(
      await createWeavon(wasm ?? fetch(bundledWasmUrl())),
    );
  }

  /** The returned HTML is untrusted. Sanitize it before use in the browser. */
  importDocument(
    input: ArrayBuffer | Uint8Array,
    format: DocumentFormat,
  ): ConversionResult<string> {
    if (input.byteLength === 0 || input.byteLength > maxDocumentBytes) {
      return { error: "invalid-input" };
    }
    return convert(() =>
      this.weavon.convert({ input, from: format, to: "html" }),
    );
  }

  exportDocument(
    html: string,
    format: DocumentFormat,
  ): ConversionResult<ExportedDocument> {
    const { extension, mediaType } = documentFormats[format];
    if (
      html.length === 0 ||
      new TextEncoder().encode(html).length > maxDocumentBytes
    ) {
      return { error: "invalid-input" };
    }
    // Notion accepts Markdown for page import; it has no native Weavon writer.
    return convert(() => {
      const bytes = this.weavon.convertBytes({
        input: html,
        from: "html",
        to: format === "notion" ? "commonmark" : format,
        standalone: format !== "notion",
      });
      return { bytes: new Uint8Array(bytes), extension, mediaType };
    });
  }
}

function convert<T>(operation: () => T): ConversionResult<T> {
  try {
    return { value: operation() };
  } catch (error) {
    if (!(error instanceof WeavonError) || error.code === ResultCode.PANIC) {
      throw error;
    }
    if (
      error.code === ResultCode.CONVERT &&
      error.message === "unsupported-pdf-text"
    ) {
      return { error: "unsupported-pdf-text" };
    }
    return { error: "conversion-failed" };
  }
}
