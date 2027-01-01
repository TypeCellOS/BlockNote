import { type FontSource, readFontBytes } from "../pdfua/fontSource.js";

const MAX_INPUT_SIZE = 30 * 1024 * 1024;

/** The unpacked font bytes and their file format, or a reason decoding failed. */
export type DecodeWebFontResult =
  | { error?: undefined; bytes: Uint8Array; extension: "ttf" | "otf" | "ttc" }
  | {
      error:
        | "unreadable"
        | "unsupported-format"
        | "unsupported-output"
        | "invalid-woff"
        | "invalid-woff2"
        | "too-large"
        | "unsupported-runtime";
    };

/** Unpack WOFF or WOFF2, or pass through TTF, OTF, and TTC font bytes. */
export async function decodeWebFont(
  source: FontSource,
): Promise<DecodeWebFontResult> {
  const inputSize = "size" in source ? source.size : source.byteLength;
  if (inputSize > MAX_INPUT_SIZE) {
    return { error: "too-large" };
  }
  const input = await readFontBytes(source);
  if (input.error !== undefined) {
    return { error: "unreadable" };
  }
  switch (fontSignature(input.bytes)) {
    case "wOFF": {
      const { decodeWoff } = await import("./decodeWoff.js");
      const decoded = await decodeWoff(input.bytes);
      return decoded.error === undefined
        ? describeFont(decoded.bytes, "unsupported-output")
        : decoded;
    }
    case "wOF2": {
      const decoded = await unpackWoff2(input.bytes);
      return decoded.error === undefined
        ? describeFont(decoded.bytes, "unsupported-output")
        : decoded;
    }
    default:
      return describeFont(input.bytes, "unsupported-format");
  }
}

async function unpackWoff2(
  input: Uint8Array,
): Promise<
  | { error?: undefined; bytes: Uint8Array }
  | { error: "invalid-woff2" | "too-large" }
> {
  const { woff2Decode } = await import("woff-lib/woff2/decode");
  let bytes: Uint8Array;
  try {
    // The decoder uses instanceof; normalize views from other realms.
    bytes = await woff2Decode(
      new Uint8Array(input.buffer, input.byteOffset, input.byteLength),
    );
  } catch {
    // woff-lib rejects malformed font data with ordinary errors.
    return { error: "invalid-woff2" };
  }
  return bytes.byteLength > MAX_INPUT_SIZE ? { error: "too-large" } : { bytes };
}

function fontSignature(bytes: Uint8Array) {
  return String.fromCharCode(...bytes.subarray(0, 4));
}

function describeFont(
  bytes: Uint8Array,
  error: "unsupported-format" | "unsupported-output",
): DecodeWebFontResult {
  switch (fontSignature(bytes)) {
    case "\0\x01\0\0":
    case "true":
      return { bytes, extension: "ttf" };
    case "OTTO":
      return { bytes, extension: "otf" };
    case "ttcf":
      return { bytes, extension: "ttc" };
    default:
      return { error };
  }
}
