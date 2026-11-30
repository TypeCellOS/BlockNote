// https://www.w3.org/TR/WOFF/
const WOFF_HEADER_SIZE = 44;
const WOFF_TABLE_SIZE = 20;
const SFNT_HEADER_SIZE = 12;
const SFNT_TABLE_SIZE = 16;
const MAX_FONT_SIZE = 30 * 1024 * 1024;

function alignedSize(size: number) {
  return Math.ceil(size / 4) * 4;
}

async function inflateTable(
  compressed: Uint8Array,
  target: Uint8Array,
): Promise<boolean> {
  const reader = new Blob([new Uint8Array(compressed)])
    .stream()
    .pipeThrough(new DecompressionStream("deflate"))
    .getReader();
  let offset = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) {
        return offset === target.length;
      }
      if (value.length > target.length - offset) {
        await reader.cancel();
        return false;
      }
      target.set(value, offset);
      offset += value.length;
    }
  } catch (error) {
    if (error instanceof TypeError) {
      return false;
    }
    throw error;
  } finally {
    reader.releaseLock();
  }
}

/** Unpack the WOFF container while preserving the original SFNT table order. */
export async function decodeWoff(
  input: Uint8Array,
): Promise<
  | { error?: undefined; bytes: Uint8Array }
  | { error: "invalid-woff" | "too-large" | "unsupported-runtime" }
> {
  const view = new DataView(input.buffer, input.byteOffset, input.byteLength);
  if (
    input.length < WOFF_HEADER_SIZE ||
    view.getUint32(8) !== input.length ||
    view.getUint16(14) !== 0
  ) {
    return { error: "invalid-woff" };
  }

  const numTables = view.getUint16(12);
  const directoryEnd = WOFF_HEADER_SIZE + numTables * WOFF_TABLE_SIZE;
  const outputSize = view.getUint32(16);
  if (outputSize > MAX_FONT_SIZE) {
    return { error: "too-large" };
  }
  // The SFNT searchRange and rangeShift fields are both uint16.
  if (numTables === 0 || numTables >= 4096 || directoryEnd > input.length) {
    return { error: "invalid-woff" };
  }

  const tables = [];
  let previousTag = -1;
  for (let index = 0; index < numTables; index++) {
    const entry = WOFF_HEADER_SIZE + index * WOFF_TABLE_SIZE;
    const tag = view.getUint32(entry);
    const offset = view.getUint32(entry + 4);
    const compressedSize = view.getUint32(entry + 8);
    const size = view.getUint32(entry + 12);
    if (tag <= previousTag || compressedSize > size) {
      return { error: "invalid-woff" };
    }
    previousTag = tag;
    tables.push({
      offset,
      compressedSize,
      size,
      directoryOffset: SFNT_HEADER_SIZE + index * SFNT_TABLE_SIZE,
      tag,
      checksum: view.getUint32(entry + 16),
    });
  }

  // Directory entries stay sorted by tag, but the table data follows its order
  // in the WOFF file. Reordering that data would invalidate checkSumAdjustment.
  tables.sort(
    (a, b) => a.offset - b.offset || a.compressedSize - b.compressedSize,
  );
  let inputEnd = directoryEnd;
  let outputEnd = SFNT_HEADER_SIZE + numTables * SFNT_TABLE_SIZE;
  for (const table of tables) {
    if (table.offset !== inputEnd) {
      return { error: "invalid-woff" };
    }
    inputEnd += alignedSize(table.compressedSize);
    outputEnd += alignedSize(table.size);
  }
  if (inputEnd > input.length || outputEnd !== outputSize) {
    return { error: "invalid-woff" };
  }
  if (
    typeof DecompressionStream === "undefined" &&
    tables.some((table) => table.compressedSize !== table.size)
  ) {
    return { error: "unsupported-runtime" };
  }

  const bytes = new Uint8Array(outputSize);
  const output = new DataView(bytes.buffer);
  const entrySelector = Math.floor(Math.log2(numTables));
  const searchRange = 2 ** entrySelector * SFNT_TABLE_SIZE;
  output.setUint32(0, view.getUint32(4));
  output.setUint16(4, numTables);
  output.setUint16(6, searchRange);
  output.setUint16(8, entrySelector);
  output.setUint16(10, numTables * SFNT_TABLE_SIZE - searchRange);

  let offset = SFNT_HEADER_SIZE + numTables * SFNT_TABLE_SIZE;
  for (const table of tables) {
    const data = input.subarray(
      table.offset,
      table.offset + table.compressedSize,
    );
    const target = bytes.subarray(offset, offset + table.size);
    if (table.compressedSize === table.size) {
      target.set(data);
    } else if (!(await inflateTable(data, target))) {
      return { error: "invalid-woff" };
    }
    const entry = table.directoryOffset;
    output.setUint32(entry, table.tag);
    output.setUint32(entry + 4, table.checksum);
    output.setUint32(entry + 8, offset);
    output.setUint32(entry + 12, table.size);
    offset += alignedSize(table.size);
  }
  return { bytes };
}
