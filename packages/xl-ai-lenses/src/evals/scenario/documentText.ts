import type { Block, InlineContent } from "@blocknote/core";

// What a check reads from a document: the text of a block, the text of
// the cells of a table, and the content of the blocks without their IDs.

type AnyBlock = Block<any, any, any>;

/** The text of a block, without the text of its children. A table has none. */
export function blockText(block: AnyBlock): string {
  return Array.isArray(block.content) ? inlineText(block.content) : "";
}

/** The text of the block with this ID. Empty if the block is not in the list. */
export function textOf(blocks: AnyBlock[], id: string): string {
  const block = blocks.find((candidate) => candidate.id === id);
  return block === undefined ? "" : blockText(block);
}

/**
 * The cells of the table with this ID as plain text, row by row. No rows if
 * the block is not a table or is not in the list.
 */
export function tableText(blocks: AnyBlock[], id: string): string[][] {
  const content = blocks.find((candidate) => candidate.id === id)?.content;
  // The content of a table is the only content that is not an array.
  if (content === undefined || Array.isArray(content)) {
    return [];
  }
  return content.rows.map((row) =>
    row.cells.map((cell) =>
      inlineText(Array.isArray(cell) ? cell : cell.content),
    ),
  );
}

/**
 * The text of the blocks as plain text, one line for each block: the text
 * of a block, the cells of a table, and then the child blocks.
 */
export function plainText(blocks: readonly AnyBlock[]): string {
  return blocks
    .flatMap((block) => {
      const own = Array.isArray(block.content)
        ? blockText(block)
        : tableText([block], block.id).flat().join(" ");
      return [own, plainText(block.children)];
    })
    .filter((line) => line !== "")
    .join("\n");
}

/** True if two documents have the same content. The IDs of the blocks can be different. */
export function sameContent(a: AnyBlock[], b: AnyBlock[]): boolean {
  return JSON.stringify(withoutIds(a)) === JSON.stringify(withoutIds(b));
}

/** The blocks without their IDs, for a comparison of content where an ID can change. */
export function withoutIds(blocks: AnyBlock[]): unknown[] {
  return blocks.map(({ id: _id, children, ...rest }) => ({
    ...rest,
    children: withoutIds(children),
  }));
}

/** The plain text of inline content: the text of each part, also in a link. */
function inlineText(content: InlineContent<any, any>[]): string {
  return content
    .map((part) => {
      if ("href" in part) {
        return part.content.map((text) => text.text).join("");
      }
      return "text" in part ? part.text : "";
    })
    .join("");
}
