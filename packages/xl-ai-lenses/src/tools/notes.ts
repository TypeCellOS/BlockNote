import type {
  FitWarning,
  LensBlock,
  TargetWarning,
} from "@blocknote/xl-ai/text-lens";

import type { ToolNote } from "../definitions/index.js";

/**
 * The notes for the warnings of the lens for one write. `before` and
 * `after` are the document before and after the write: a note has the text
 * of its block after the write, or before it if the write removed the
 * block.
 *
 * @internal
 */
export function warningNotes(
  warnings: readonly (TargetWarning | FitWarning)[],
  before: readonly LensBlock[],
  after: readonly LensBlock[],
): ToolNote[] {
  return warnings.map((warning) => ({
    warning: warning.type,
    text: previewOf(after, warning.id) ?? previewOf(before, warning.id),
  }));
}

/** The start of the text of a block, or `undefined` if the document does not have the block. */
function previewOf(
  blocks: readonly LensBlock[],
  id: string,
): string | undefined {
  const stack = [...blocks];
  for (let block = stack.pop(); block !== undefined; block = stack.pop()) {
    if (block.id === id) {
      const text = inlineText(block.content);
      return text.length > 60 ? `${text.slice(0, 60)}…` : text;
    }
    stack.push(...block.children);
  }
  return undefined;
}

/** The plain text of inline content: styled text, links and custom inline content. */
function inlineText(content: unknown): string {
  if (!Array.isArray(content)) {
    return "";
  }
  return content
    .map((item: unknown) => {
      if (typeof item !== "object" || item === null) {
        return "";
      }
      if ("text" in item && typeof item.text === "string") {
        return item.text;
      }
      if ("content" in item) {
        return typeof item.content === "string"
          ? item.content
          : inlineText(item.content);
      }
      return "";
    })
    .join("");
}
