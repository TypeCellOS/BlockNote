/**
 * Split leading whitespace and trailing whitespace / terminal hard breaks away
 * from inline Markdown content. Returns an empty `content` string when the text
 * contains only whitespace or hard breaks.
 */
export function splitBoundaryWhitespace(text: string): {
  leading: string;
  content: string;
  trailing: string;
} {
  // Keep each serialized <br> (backslash + newline) intact when trimming the end.
  let end = text.length;
  while (end > 0 && /\s/.test(text[end - 1])) {
    end -= text.endsWith("\\\n", end) ? 2 : 1;
  }
  if (!end) {
    return { leading: text, content: "", trailing: "" };
  }

  const content = text.slice(0, end).trimStart();
  return {
    leading: text.slice(0, end - content.length),
    content,
    trailing: text.slice(end),
  };
}

/**
 * Move boundary whitespace and terminal hard breaks outside emphasis/strikethrough
 * delimiters so they parse as Markdown. Leave whitespace/hard-break-only content
 * unwrapped.
 */
export function wrapWithDelimiter(text: string, delimiter: string): string {
  const { leading, content, trailing } = splitBoundaryWhitespace(text);
  if (!content) {
    return text;
  }

  return `${leading}${delimiter}${content}${delimiter}${trailing}`;
}
