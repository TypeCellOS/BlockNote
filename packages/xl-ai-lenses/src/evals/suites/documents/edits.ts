import type { PartialBlock } from "@blocknote/core";

// Changes to a document as data. A case uses them to make its document (a
// typo in one block) or its expected document (a section at a new place)
// from a document of this folder.

/**
 * The blocks with each occurrence of a text replaced by a different text, in
 * each block and in each part of its content.
 */
export function replaced<T>(blocks: T[], from: string, to: string): T[] {
  return JSON.parse(JSON.stringify(blocks).replaceAll(from, to));
}

/** The document with a change to the text of one block: the first part of its content. */
export function withText(
  blocks: PartialBlock<any, any, any>[],
  id: string,
  change: (text: string) => string,
): PartialBlock<any, any, any>[] {
  return blocks.map((block) => {
    if (block.id !== id || !Array.isArray(block.content)) {
      return block;
    }
    const [first, ...rest] = block.content as { text: string }[];
    return {
      ...block,
      content: [{ ...first, text: change(first.text) }, ...rest],
    };
  }) as PartialBlock<any, any, any>[];
}

/**
 * The section of the heading with this ID: the heading and each block below
 * it, up to the next heading of the same level or of a higher level.
 */
export function section<Block extends PartialBlock>(
  document: Block[],
  headingId: string,
): Block[] {
  const start = document.findIndex((block) => block.id === headingId);
  const heading = document[start];
  if (heading?.type !== "heading") {
    throw new Error(`The document has no heading with the ID ${headingId}.`);
  }
  const level = heading.props?.level ?? 1;
  const length = document
    .slice(start + 1)
    .findIndex(
      (block) => block.type === "heading" && (block.props?.level ?? 1) <= level,
    );
  return document.slice(start, length === -1 ? undefined : start + 1 + length);
}

/**
 * The document with these blocks of it directly before the block with this
 * ID. Each block keeps its ID.
 */
export function movedBefore<Block extends PartialBlock>(
  document: Block[],
  blocks: Block[],
  id: string,
): Block[] {
  const rest = document.filter((block) => !blocks.includes(block));
  const index = rest.findIndex((block) => block.id === id);
  return [...rest.slice(0, index), ...blocks, ...rest.slice(index)];
}
