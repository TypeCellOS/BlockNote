import type {
  DefaultStyleSchema,
  PartialBlock,
  PartialLink,
  StyledText,
} from "@blocknote/core";

// Short functions to write a document for the evals as blocks. A document
// that is written here was not public before it was in this repository: a
// model whose training ended before that time cannot know it. The functions
// can also give a block data that markdown does not show (a text color, an
// alignment), as the documents of users have it.

// The types of the default schema: the compiler refuses a block, a prop or
// a style that the editor does not have.
type Block = PartialBlock;

/** A part of the text of a block: text with styles, or a link. */
type Part = StyledText<DefaultStyleSchema> | PartialLink<DefaultStyleSchema>;

/** The text of a block: plain text, or a list of plain texts and parts. */
type Text = string | (string | Part)[];

export function bold(text: string): Part {
  return { type: "text", text, styles: { bold: true } };
}

export function italic(text: string): Part {
  return { type: "text", text, styles: { italic: true } };
}

/** Text in the code style, inside a line of text. */
export function inlineCode(text: string): Part {
  return { type: "text", text, styles: { code: true } };
}

/** Text with a text color. Markdown does not show the color. */
export function colored(text: string, textColor: string): Part {
  return { type: "text", text, styles: { textColor } };
}

export function link(text: string, href: string): Part {
  return { type: "link", href, content: text };
}

/** A heading. Markdown does not show the alignment of its text. */
export function heading(
  level: 1 | 2 | 3,
  text: Text,
  props: { textAlignment?: "center" | "right" } = {},
): Block {
  return { type: "heading", props: { level, ...props }, content: parts(text) };
}

export function paragraph(text: Text): Block {
  return { type: "paragraph", content: parts(text) };
}

export function bullet(text: Text, children: Block[] = []): Block {
  return { type: "bulletListItem", content: parts(text), children };
}

export function numbered(text: Text, children: Block[] = []): Block {
  return { type: "numberedListItem", content: parts(text), children };
}

export function checkItem(text: Text, checked = false): Block {
  return { type: "checkListItem", props: { checked }, content: parts(text) };
}

export function quote(text: Text): Block {
  return { type: "quote", content: parts(text) };
}

export function codeBlock(language: string, code: string): Block {
  return { type: "codeBlock", props: { language }, content: code };
}

/** A table whose first row is the header row. */
export function table(rows: Text[][]): Block {
  return {
    type: "table",
    content: {
      type: "tableContent",
      headerRows: 1,
      rows: rows.map((cells) => ({ cells: cells.map(parts) })),
    },
  };
}

/**
 * The block with a name as its ID. A check can then name the block, and
 * stays correct if the document gets more blocks.
 */
export function named(id: string, block: Block): Block {
  return { ...block, id };
}

/** A block of a written document: it has an ID. */
type WrittenBlock = Block & { id: string };

/**
 * The blocks as a document: each block without a name gets the ID `b1`,
 * `b2`, … in the order of the document. A sub-item gets the ID of its
 * parent with its number: `b12.1`.
 */
export function document(blocks: Block[]): WrittenBlock[] {
  return blocks.map((block, index) => withIds(block, `b${index + 1}`));
}

function withIds(block: Block, id: string): WrittenBlock {
  const own = block.id ?? id;
  return {
    ...block,
    id: own,
    children: (block.children ?? []).map((child, index) =>
      withIds(child, `${own}.${index + 1}`),
    ),
  };
}

function plain(text: string): Part {
  return { type: "text", text, styles: {} };
}

function parts(text: Text): Part[] {
  if (typeof text === "string") {
    return [plain(text)];
  }
  return text.map((part) => (typeof part === "string" ? plain(part) : part));
}
