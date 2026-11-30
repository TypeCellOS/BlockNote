import { type FontSource, readFontBytes } from "../pdfua/fontSource.js";

const MAX_INPUT_SIZE = 30 * 1024 * 1024;

/** The unpacked font bytes and their file format, or a reason decoding failed. */
type DecodedFont =
  | { error?: undefined; bytes: Uint8Array; extension: "ttf" | "otf" }
  | { error: "unsupported-output" };

export type DecodeWebFontResult =
  | DecodedFont
  | {
      error:
        | "unreadable"
        | "not-webfont"
        | "invalid-woff"
        | "invalid-woff2"
        | "too-large"
        | "unsupported-runtime";
    };

/** Unpack a single WOFF or WOFF2 font, detected from its signature. */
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
        ? describeFont(decoded.bytes)
        : decoded;
    }
    case "wOF2": {
      const decoded = await unpackWoff2(input.bytes);
      return decoded.error === undefined
        ? describeFont(decoded.bytes)
        : decoded;
    }
    default:
      return { error: "not-webfont" };
  }
}

async function unpackWoff2(
  input: Uint8Array,
): Promise<
  | { error?: undefined; bytes: Uint8Array }
  | { error: "invalid-woff2" | "too-large" | "unsupported-runtime" }
> {
  if (typeof WebAssembly === "undefined") {
    return { error: "unsupported-runtime" };
  }
  const {
    default: decompress,
    isWoff2Error,
    preload,
  } = await import("woff2-encoder/decompress");
  try {
    await preload();
  } catch (error) {
    if (
      error instanceof EvalError ||
      error instanceof WebAssembly.CompileError ||
      error instanceof WebAssembly.RuntimeError
    ) {
      // Emscripten wraps blocked WASM compilation in a RuntimeError.
      return { error: "unsupported-runtime" };
    }
    throw error;
  }
  try {
    // The decoder uses instanceof; normalize views from other realms.
    const bytes = new Uint8Array(
      input.buffer,
      input.byteOffset,
      input.byteLength,
    );
    return { bytes: await decompress(bytes) };
  } catch (error) {
    if (isWoff2Error(error)) {
      if (error.code === "MAX_SIZE_EXCEEDED") {
        return { error: "too-large" };
      }
      if (error.code === "DECOMPRESS_FAILED") {
        return { error: "invalid-woff2" };
      }
    }
    throw error;
  }
}

function fontSignature(bytes: Uint8Array) {
  return String.fromCharCode(...bytes.subarray(0, 4));
}

function describeFont(bytes: Uint8Array): DecodedFont {
  switch (fontSignature(bytes)) {
    case "\0\x01\0\0":
    case "true":
      return { bytes, extension: "ttf" };
    case "OTTO":
      return { bytes, extension: "otf" };
    default:
      return { error: "unsupported-output" };
  }
}
