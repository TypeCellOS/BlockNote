/** An already-loaded font file. Accepts browser File and Node Buffer. */
export type FontSource = Blob | ArrayBuffer | Uint8Array;

export async function readFontBytes(
  source: FontSource,
): Promise<{ bytes: Uint8Array; error?: undefined } | { error: string }> {
  let data: ArrayBuffer | Uint8Array;
  try {
    data = "arrayBuffer" in source ? await source.arrayBuffer() : source;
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
    return { error: "Could not read the font file." };
  }
  return { bytes: ArrayBuffer.isView(data) ? data : new Uint8Array(data) };
}
