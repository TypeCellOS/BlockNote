/** An already-loaded font file. Accepts browser File and Node Buffer. */
export type FontSource = Blob | ArrayBuffer | Uint8Array;

/** A supplied face could not be embedded in the DOCX. */
export class FontEmbeddingError extends Error {
  public readonly exporter = "DOCX";

  constructor(
    public readonly family: string,
    public readonly face: "regular" | "bold" | "italic" | "boldItalic",
    reason: string,
    options?: ErrorOptions,
  ) {
    super(
      `DOCX: ${family} ${face}: ${reason} Supply a static TrueType font file.`,
      options,
    );
    this.name = "FontEmbeddingError";
  }
}

export async function readFontBytes(source: FontSource): Promise<Uint8Array> {
  const data = "arrayBuffer" in source ? await source.arrayBuffer() : source;
  return ArrayBuffer.isView(data) ? data : new Uint8Array(data);
}

export async function readTrueTypeFace(
  source: FontSource,
  family: string,
  face: FontEmbeddingError["face"],
): Promise<Uint8Array> {
  let bytes: Uint8Array;
  try {
    bytes = await readFontBytes(source);
  } catch (error) {
    if (
      typeof error !== "object" ||
      error === null ||
      !("name" in error) ||
      (error.name !== "NotReadableError" &&
        error.name !== "NotFoundError" &&
        error.name !== "SecurityError")
    ) {
      throw error;
    }
    throw new FontEmbeddingError(
      family,
      face,
      "Could not read the font file.",
      {
        cause: error,
      },
    );
  }
  const signature = String.fromCharCode(...bytes.subarray(0, 4));
  switch (signature) {
    case "\0\x01\0\0":
    case "true":
      break;
    case "wOFF":
      throw new FontEmbeddingError(family, face, "WOFF is not supported.");
    case "wOF2":
      throw new FontEmbeddingError(family, face, "WOFF2 is not supported.");
    default:
      throw new FontEmbeddingError(family, face, "Expected a TrueType font.");
  }

  // Only inspect the sfnt directory to identify a static TrueType face.
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tableCount = view.byteLength >= 12 ? view.getUint16(4) : 0;
  const directoryEnd = 12 + tableCount * 16;
  if (tableCount === 0 || directoryEnd > view.byteLength) {
    throw new FontEmbeddingError(
      family,
      face,
      "Invalid TrueType table directory.",
    );
  }
  const tags = new Set<number>();
  for (let entry = 12; entry < directoryEnd; entry += 16) {
    const offset = view.getUint32(entry + 8);
    const size = view.getUint32(entry + 12);
    if (offset < directoryEnd || offset + size > view.byteLength) {
      throw new FontEmbeddingError(
        family,
        face,
        "Invalid TrueType table directory.",
      );
    }
    tags.add(view.getUint32(entry));
  }
  if (tags.has(0x66766172)) {
    // fvar
    throw new FontEmbeddingError(
      family,
      face,
      "Variable fonts are not supported.",
    );
  }
  if (!tags.has(0x676c7966) || !tags.has(0x6c6f6361)) {
    // glyf, loca
    throw new FontEmbeddingError(
      family,
      face,
      "Missing TrueType outline tables.",
    );
  }
  return bytes;
}
