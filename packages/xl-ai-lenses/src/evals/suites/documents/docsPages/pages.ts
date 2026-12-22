import type { PartialBlock } from "@blocknote/core";

import handbookBlocks from "./handbook.json";
import manipulatingContentBlocks from "./manipulating-content.json";
import supportedFormatsBlocks from "./supported-formats.json";
import textUpdatesBlocks from "./text-updates.json";

// Real pages of the BlockNote docs, as blocks (the JSON files of this
// folder). The block IDs of each document are `b1`, `b2`, … in the order of
// the document.

type Document = PartialBlock<any, any, any>[];

/** Seven pages, one after the other: 392 blocks. */
export const handbook = handbookBlocks as Document;
/** The page "Manipulating Blocks": 48 blocks. */
export const manipulatingContent = manipulatingContentBlocks as Document;
/** The page "Format Interoperability": 41 blocks, with a table and code blocks. */
export const supportedFormats = supportedFormatsBlocks as Document;
/** The page "Text Updates": 52 blocks, with a table. */
export const textUpdates = textUpdatesBlocks as Document;

/** The IDs of the blocks from `b<from>` to `b<to>`. */
export function range(from: number, to: number): string[] {
  return Array.from(
    { length: to - from + 1 },
    (_, index) => `b${from + index}`,
  );
}
