import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { deflateSync } from "node:zlib";
import { assert, expect, vi } from "vite-plus/test";
import { woff2Encode } from "woff-lib/woff2/encode";
import { unreadableFontBlob } from "../../../../tests/src/fixtures/exporters/unreadableFont.js";
import { decodeWebFont } from "./index.js";

function readFont(file: string) {
  return readFileSync(
    new URL(`../../../../shared/assets/fonts/${file}`, import.meta.url),
  );
}

// Wrap an existing font's tables in WOFF, retaining their physical order.
function makeWoff(font: Buffer) {
  const count = font.readUInt16BE(4);
  const tables = Array.from({ length: count }, (_, index) => {
    const entry = 12 + index * 16;
    const offset = font.readUInt32BE(entry + 8);
    const length = font.readUInt32BE(entry + 12);
    const raw = font.subarray(offset, offset + length);
    const compressed = deflateSync(raw);
    return {
      entry,
      offset,
      length,
      data: compressed.length < length ? compressed : raw,
      directoryOffset: 44 + index * 20,
    };
  });
  const directoryEnd = 44 + count * 20;
  const size = tables.reduce(
    (end, table) => end + Math.ceil(table.data.length / 4) * 4,
    directoryEnd,
  );
  const woff = Buffer.alloc(size);
  woff.write("wOFF");
  woff.writeUInt32BE(font.readUInt32BE(0), 4);
  woff.writeUInt32BE(size, 8);
  woff.writeUInt16BE(count, 12);
  woff.writeUInt32BE(font.length, 16);
  let offset = directoryEnd;
  for (const table of tables.sort((a, b) => a.offset - b.offset)) {
    const entry = table.directoryOffset;
    woff.writeUInt32BE(font.readUInt32BE(table.entry), entry);
    woff.writeUInt32BE(offset, entry + 4);
    woff.writeUInt32BE(table.data.length, entry + 8);
    woff.writeUInt32BE(table.length, entry + 12);
    woff.writeUInt32BE(font.readUInt32BE(table.entry + 4), entry + 16);
    table.data.copy(woff, offset);
    offset += Math.ceil(table.data.length / 4) * 4;
  }
  return woff;
}

it("decodes WOFF2 without WebAssembly", async () => {
  const woff2 = woff2Encode(readFont("GeistMono-Regular.ttf"), { quality: 4 });
  vi.stubGlobal("WebAssembly", undefined);
  try {
    const result = await decodeWebFont(woff2);
    assert(result.error === undefined);
    expect(result.extension).toBe("ttf");
  } finally {
    vi.unstubAllGlobals();
  }
});

it("decodes TrueType and CFF webfonts in parallel", async () => {
  const [ttf, otf] = [
    "GeistMono-Regular.ttf",
    "newcm/NewCMMath-Regular.otf",
  ].map((file) => woff2Encode(readFont(file), { quality: 4 }));
  const [trueType, openType, repeated] = await Promise.all([
    decodeWebFont(new Blob([new Uint8Array(ttf)])),
    decodeWebFont(new Uint8Array(otf).buffer),
    decodeWebFont(ttf),
  ]);
  assert(trueType.error === undefined);
  assert(openType.error === undefined);
  expect(trueType.extension).toBe("ttf");
  expect(openType.extension).toBe("otf");
  expect(trueType.bytes.slice(0, 4)).toEqual(Uint8Array.of(0, 1, 0, 0));
  expect(openType.bytes.slice(0, 4)).toEqual(Uint8Array.of(79, 84, 84, 79));
  expect(repeated).toEqual(trueType);

  const otherRealm: Uint8Array = runInNewContext(
    "const padded = new Uint8Array(input.length + 2); padded.set(input, 1); padded.subarray(1, -1);",
    { input: ttf },
  );
  expect(await decodeWebFont(otherRealm)).toEqual(trueType);
});

it.for([
  ["GeistMono-Regular.ttf", "ttf"],
  ["newcm/NewCMMath-Regular.otf", "otf"],
] as const)(
  "restores the original SFNT bytes from WOFF (%s)",
  async ([file, extension]) => {
    const original = readFont(file);
    const woff = makeWoff(original);
    const result = await decodeWebFont(
      new Blob([woff], { type: "font/woff2" }),
    );
    assert(result.error === undefined);
    expect(result.extension).toBe(extension);
    expect(Buffer.compare(result.bytes, original)).toBe(0);
  },
);

it.for([
  ["GeistMono-Regular.ttf", "ttf"],
  ["newcm/NewCMMath-Regular.otf", "otf"],
] as const)(
  "passes %s through without copying the bytes",
  async ([file, extension]) => {
    const bytes = readFont(file);
    const result = await decodeWebFont(bytes);
    assert(result.error === undefined);
    expect(result.extension).toBe(extension);
    expect(result.bytes).toBe(bytes);
  },
);

it("reports an unrecognized font format", async () => {
  expect(await decodeWebFont(Uint8Array.of(1, 2, 3, 4))).toEqual({
    error: "unsupported-format",
  });
});

it("rejects malformed WOFF files before exposing a partial font", async () => {
  const woff = makeWoff(readFont("GeistMono-Regular.ttf"));
  const oversized = Buffer.from(woff);
  oversized.writeUInt32BE(31 * 1024 * 1024, 16);
  const badOffset = Buffer.from(woff);
  badOffset.writeUInt32BE(0, 48);
  const badDeflate = Buffer.from(woff);
  const wrongInflatedSize = Buffer.from(woff);
  for (let entry = 44; entry < 44 + woff.readUInt16BE(12) * 20; entry += 20) {
    const tableSize = woff.readUInt32BE(entry + 12);
    if (woff.readUInt32BE(entry + 8) < tableSize - 4) {
      badDeflate[woff.readUInt32BE(entry + 4)] = 0;
      wrongInflatedSize.writeUInt32BE(tableSize - 4, entry + 12);
      wrongInflatedSize.writeUInt32BE(woff.readUInt32BE(16) - 4, 16);
      break;
    }
  }
  expect(await decodeWebFont(woff.subarray(0, 12))).toEqual({
    error: "invalid-woff",
  });
  expect(await decodeWebFont(badOffset)).toEqual({ error: "invalid-woff" });
  expect(await decodeWebFont(badDeflate)).toEqual({ error: "invalid-woff" });
  expect(await decodeWebFont(wrongInflatedSize)).toEqual({
    error: "invalid-woff",
  });
  expect(await decodeWebFont(oversized)).toEqual({ error: "too-large" });
});

it("returns explicit errors for unreadable fonts and invalid WOFF2", async () => {
  const header = new Uint8Array(48);
  header.set([0x77, 0x4f, 0x46, 0x32]); // wOF2
  expect(await decodeWebFont(await unreadableFontBlob())).toEqual({
    error: "unreadable",
  });
  expect(await decodeWebFont(header)).toEqual({ error: "invalid-woff2" });
});

it("rejects oversized uploads without reading them", async () => {
  const file = new Blob();
  vi.spyOn(file, "size", "get").mockReturnValue(31 * 1024 * 1024);
  const read = vi.spyOn(file, "arrayBuffer");
  expect(await decodeWebFont(file)).toEqual({ error: "too-large" });
  expect(read).not.toHaveBeenCalled();
});

it.for(["NotFoundError", "SecurityError"])(
  "treats a browser %s as unreadable",
  async (name) => {
    const file = new Blob();
    vi.spyOn(file, "arrayBuffer").mockRejectedValue(new DOMException("", name));
    expect(await decodeWebFont(file)).toEqual({ error: "unreadable" });
  },
);

it("handles file-read errors from another realm", async () => {
  const file = new Blob();
  const error: unknown = runInNewContext(
    'new class DOMException extends Error { name = "NotReadableError"; }',
  );
  vi.spyOn(file, "arrayBuffer").mockRejectedValue(error);
  expect(await decodeWebFont(file)).toEqual({ error: "unreadable" });
});
