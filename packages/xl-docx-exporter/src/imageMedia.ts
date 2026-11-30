import type { IImageOptions } from "docx";
import { imageMeta } from "image-meta";

type ImageMedia =
  | Pick<Extract<IImageOptions, { type: "svg" }>, "type" | "data" | "fallback">
  | Pick<Exclude<IImageOptions, { type: "svg" }>, "type" | "data">;

const transparentPng =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=";

// Bound the raster fallback's allocation without changing the vector or its
// layout in the document.
const maxSvgFallbackSide = 4096;

type PreparedImage = { media: ImageMedia; width: number; height: number };

function isPositiveDimension(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value) && value > 0;
}

function readImageMetadata(bytes: Uint8Array) {
  try {
    const meta = imageMeta(bytes);
    if (meta.type === "bmp" && bytes.length >= 26) {
      const header = new DataView(
        bytes.buffer,
        bytes.byteOffset,
        bytes.byteLength,
      );
      // BITMAPCOREHEADER stores dimensions as 16-bit values; image-meta
      // assumes the 32-bit fields of later BMP headers.
      if (header.getUint32(14, true) === 12) {
        return {
          type: meta.type,
          width: header.getUint16(18, true),
          height: header.getUint16(20, true),
        };
      }
    }
    if (
      meta.type !== "svg" ||
      (isPositiveDimension(meta.width) && isPositiveDimension(meta.height))
    ) {
      return meta;
    }

    // image-meta expects a single space, but SVG permits commas and repeated
    // whitespace. Retry using a normalized copy, then embed the original bytes.
    const source = new TextDecoder().decode(bytes);
    const normalized = source.replace(
      /(<svg\b[^>]*?\s)viewBox\s*=\s*(["'])(.*?)\2/s,
      (_, prefix: string, quote: string, value: string) =>
        `${prefix}viewBox=${quote}${value
          .trim()
          .split(/[\s,]+/)
          .join(" ")}${quote}`,
    );
    return normalized === source
      ? meta
      : imageMeta(new TextEncoder().encode(normalized));
  } catch {
    // The parser throws for unrecognized formats and malformed headers.
    return undefined;
  }
}

async function decodeBitmap(blob: Blob) {
  try {
    return await createImageBitmap(blob);
  } catch (error) {
    // An unsupported or corrupt image cannot be embedded.
    if (error instanceof DOMException && error.name === "InvalidStateError") {
      return undefined;
    }
    throw error;
  }
}

async function encodePng(
  source: CanvasImageSource,
  width: number,
  height: number,
) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("Could not create canvas for DOCX image conversion");
  }
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  return blob?.arrayBuffer();
}

async function rasterizeSvg(data: ArrayBuffer, width: number, height: number) {
  const svg = new DOMParser().parseFromString(
    new TextDecoder().decode(data),
    "image/svg+xml",
  ).documentElement;
  if (
    svg.localName !== "svg" ||
    svg.namespaceURI !== "http://www.w3.org/2000/svg"
  ) {
    return undefined;
  }
  const scale = Math.min(1, maxSvgFallbackSide / Math.max(width, height));
  if (scale < 1 && !svg.hasAttribute("viewBox")) {
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  }
  const rasterWidth = Math.ceil(width * scale);
  const rasterHeight = Math.ceil(height * scale);
  // Set dimensions on the rasterization copy, so SVGs with only a viewBox
  // have an intrinsic size when drawn to a canvas (including in WebKit).
  svg.setAttribute("width", String(rasterWidth));
  svg.setAttribute("height", String(rasterHeight));
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
    new XMLSerializer().serializeToString(svg),
  )}`;
  try {
    await image.decode();
  } catch (error) {
    if (error instanceof DOMException && error.name === "EncodingError") {
      return undefined;
    }
    throw error;
  }
  return encodePng(image, rasterWidth, rasterHeight);
}

export async function prepareImageMedia(
  blob: Blob,
): Promise<PreparedImage | undefined> {
  const data = await blob.arrayBuffer();
  const meta = readImageMetadata(new Uint8Array(data));
  const inBrowser = typeof document !== "undefined";
  let nativeRaster: PreparedImage | undefined;

  if (
    meta &&
    isPositiveDimension(meta.width) &&
    isPositiveDimension(meta.height)
  ) {
    const { type, width, height } = meta;
    if (type === "svg") {
      const fallback = inBrowser
        ? await rasterizeSvg(data, width, height)
        : undefined;
      return {
        media: {
          type,
          data,
          fallback: { type: "png", data: fallback ?? transparentPng },
        },
        width,
        height,
      };
    }
    if (type === "jpg" || type === "png" || type === "gif" || type === "bmp") {
      // Size the JPEG frame to its stored pixels: not all DOCX viewers apply EXIF.
      nativeRaster = { media: { type, data }, width, height };
    }
  }

  if (!inBrowser || typeof createImageBitmap !== "function") {
    return nativeRaster;
  }
  // Decode native images too: a valid header can hide truncated pixel data.
  // Clear the declared MIME type for known formats so the decoder sniffs the bytes.
  const bitmap = await decodeBitmap(nativeRaster ? blob.slice() : blob);
  if (!bitmap) {
    return undefined;
  }
  try {
    if (nativeRaster) {
      return nativeRaster;
    }
    const { width, height } = bitmap;
    const png = await encodePng(bitmap, width, height);
    return png && { media: { type: "png", data: png }, width, height };
  } finally {
    bitmap.close();
  }
}
