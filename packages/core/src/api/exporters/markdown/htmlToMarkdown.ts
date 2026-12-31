import { parseLinkFigure } from "../../../blocks/File/helpers/parse/parseLinkFigure.js";
import { detachedDoc } from "../../../util/detachedDoc.js";
import { parseAutolinkLiteral } from "../../parsers/markdown/autolink.js";
import { formatLinkDestination } from "./formatLinkDestination.js";
import {
  splitBoundaryWhitespace,
  wrapWithDelimiter,
} from "./wrapWithDelimiter.js";

/**
 * Custom HTML-to-Markdown serializer for BlockNote.
 * Replaces the unified/rehype-remark pipeline with a direct DOM-based implementation.
 *
 * Input: HTML string from createExternalHTMLExporter
 * Output: GFM-compatible markdown string
 */

/**
 * Convert an HTML string (from BlockNote's external HTML exporter) to markdown.
 */
export function htmlToMarkdown(html: string): string {
  // Use a temporary element to parse HTML. This works in both browser and
  // server (JSDOM) environments, unlike `new DOMParser()` which may not be
  // globally available in Node.js.
  const container = detachedDoc().createElement("div");
  container.innerHTML = html;
  const result = serializeChildren(container, {
    indent: "",
    inListItem: false,
  });
  return result.trim() + "\n";
}

/** A serialized hard break: a backslash at the end of the line. */
const HARD_BREAK = "\\\n";
const AUTOLINK_PREFIX = /^(https?:\/\/|www\.)/i;

interface SerializeContext {
  indent: string; // current indentation prefix for list nesting
  // True when the current node is being serialized as continuation content
  // of a parent list item. Used to suppress trailing blank lines that would
  // otherwise turn the parent list into a "loose" list.
  inListItem: boolean;
}

// ─── Main Serializer ─────────────────────────────────────────────────────────

function serializeChildren(node: Node, ctx: SerializeContext): string {
  let result = "";
  for (const child of Array.from(node.childNodes)) {
    result += serializeNode(child, ctx);
  }

  return result;
}

function serializeNode(node: Node, ctx: SerializeContext): string {
  if (node.nodeType === 3 /* Node.TEXT_NODE */) {
    return node.textContent || "";
  }

  if (node.nodeType !== 1 /* Node.ELEMENT_NODE */) {
    return "";
  }

  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  switch (tag) {
    case "p":
      return serializeParagraph(el, ctx);
    case "h1":
    case "h2":
    case "h3":
    case "h4":
    case "h5":
    case "h6":
      return serializeHeading(el, ctx);
    case "blockquote":
      return serializeBlockquote(el, ctx);
    case "pre":
      return serializeCodeBlock(el, ctx);
    case "ul":
    case "ol":
      return serializeList(el, ctx);
    case "table":
      return serializeTable(el, ctx);
    case "hr":
      return ctx.indent + "***\n\n";
    case "math":
      return serializeMathBlock(el, ctx);
    case "img":
      return serializeImage(el, ctx);
    case "video":
      return serializeVideo(el, ctx);
    case "audio":
      return serializeAudio(el, ctx);
    case "embed":
      return serializeEmbed(el, ctx);
    case "figure":
      return serializeFigure(el, ctx);
    case "a":
      // Block-level link (file block)
      return serializeBlockLink(el, ctx);
    case "details":
      return serializeDetails(el, ctx);
    case "br":
      return "";
    default:
      return serializeChildren(el, ctx);
  }
}

// ─── Block Serializers ───────────────────────────────────────────────────────

function serializeParagraph(el: HTMLElement, ctx: SerializeContext): string {
  const content = escapeBlockStart(serializeBlockText(el));
  if (ctx.inListItem) {
    return content;
  }
  return ctx.indent + content + "\n\n";
}

function serializeHeading(el: HTMLElement, ctx: SerializeContext): string {
  const level = parseInt(el.tagName[1], 10);
  const prefix = "#".repeat(level) + " ";
  // A trailing run of hashes after whitespace would close the ATX heading.
  const content = serializeBlockText(el, "html").replace(
    /(^|[ \t])(?=#+[ \t]*$)/,
    "$1\\",
  );
  return ctx.indent + prefix + content + "\n\n";
}

function serializeBlockquote(el: HTMLElement, ctx: SerializeContext): string {
  const parts: string[] = [];
  const innerCtx: SerializeContext = { indent: "", inListItem: false };
  for (const child of Array.from(el.children)) {
    const tag = child.tagName.toLowerCase();
    if (tag === "p") {
      parts.push(escapeBlockStart(serializeBlockText(child)));
    } else if (["ul", "ol", "pre", "blockquote", "table", "hr"].includes(tag)) {
      parts.push(serializeNode(child, innerCtx).trim());
    }
  }

  // With no block-level children, treat the entire quote as inline content.
  const content = parts.length
    ? parts.join("\n\n")
    : escapeBlockStart(serializeBlockText(el));
  const lines = content.split("\n");
  return lines.map((line) => ctx.indent + "> " + line).join("\n") + "\n\n";
}

function serializeCodeBlock(el: HTMLElement, ctx: SerializeContext): string {
  const codeEl = el.querySelector("code");
  if (!codeEl) {
    return "";
  }

  const language =
    codeEl.getAttribute("data-language") ||
    extractLanguageFromClass(codeEl.className);

  // Extract code content, handling <br> elements as newlines
  const code = extractCodeContent(codeEl);

  // A backtick fence cannot have a backtick in its info string.
  const fenceCharacter = language.includes("`") ? "~" : "`";
  const fenceRuns = fenceCharacter === "~" ? /~+/g : /`+/g;
  let fenceLength = 3;
  for (const [run] of code.matchAll(fenceRuns)) {
    fenceLength = Math.max(fenceLength, run.length + 1);
  }
  const fence = fenceCharacter.repeat(fenceLength);
  const opening =
    fence + (language.startsWith(fenceCharacter) ? " " : "") + language;

  // For empty code blocks, don't add a newline between the fences
  if (!code) {
    return ctx.indent + opening + "\n" + ctx.indent + fence + "\n\n";
  }

  // Every (non-blank) line carries the indent - inside a list item or
  // blockquote, an unindented line would end the parent container. Blank
  // lines stay blank: they don't terminate an indented fence, and indenting
  // them would add trailing whitespace.
  const lines = [
    opening,
    ...(code.endsWith("\n") ? code.slice(0, -1) : code).split("\n"),
    fence,
  ];
  return (
    lines.map((line) => (line ? ctx.indent + line : line)).join("\n") + "\n\n"
  );
}

// The LaTeX source of a MathML element, taken from the annotation KaTeX
// embeds in its output (also what external HTML parsing reads). Falls back to
// the element's text content for MathML from other sources.
function extractMathLatexSource(el: Element): string {
  const annotation = el.querySelector(
    'annotation[encoding="application/x-tex"]',
  );
  return (annotation?.textContent ?? el.textContent ?? "").trim();
}

function serializeMathBlock(el: HTMLElement, ctx: SerializeContext): string {
  const latex = extractMathLatexSource(el);
  // Every (non-blank) line carries the indent - inside a list item or
  // blockquote, an unindented line would end the parent container.
  return (
    ["$$", ...latex.split("\n"), "$$"]
      .map((line) => (line ? ctx.indent + line : line))
      .join("\n") + "\n\n"
  );
}

function extractCodeContent(el: Element): string {
  let result = "";
  for (const child of Array.from(el.childNodes)) {
    if (child.nodeType === 3 /* Node.TEXT_NODE */) {
      result += child.textContent || "";
    } else if (child.nodeType === 1 /* Node.ELEMENT_NODE */) {
      const tag = (child as HTMLElement).tagName.toLowerCase();
      if (tag === "br") {
        result += "\n";
      } else {
        result += extractCodeContent(child as Element);
      }
    }
  }
  return result;
}

function extractLanguageFromClass(className: string): string {
  const match = className.match(/language-(\S+)/);
  return match ? match[1] : "";
}

function serializeList(el: HTMLElement, ctx: SerializeContext): string {
  const ordered = el.tagName.toLowerCase() === "ol";
  let result = "";
  if (ordered && el.previousElementSibling?.tagName.toLowerCase() === "ol") {
    // A blank line alone would join these lists and lose the second start.
    result = (ctx.inListItem ? "\n" : "") + ctx.indent + "<!-- -->\n\n";
  }
  const items = Array.from(el.children).filter(
    (child) => child.tagName.toLowerCase() === "li",
  );
  const startNum = ordered ? parseInt(el.getAttribute("start") || "1", 10) : 1;
  for (const [index, item] of items.entries()) {
    const marker = ordered ? `${startNum + index}. ` : "* ";
    result += serializeListItem(item, marker, ctx);
  }

  // Separate top-level lists from the next block. Inside an item, the blank
  // line could turn the parent list into a loose list.
  if (!ctx.inListItem) {
    result += "\n";
  }
  return result;
}

function serializeListItem(
  el: Element,
  marker: string,
  ctx: SerializeContext,
): string {
  const children = Array.from(el.children);
  let checkbox: HTMLInputElement | null = null;
  let details: Element | null = null;
  let firstContentEl: Element | null = null;

  for (const child of children) {
    const tag = child.tagName.toLowerCase();
    if (tag === "input" && (child as HTMLInputElement).type === "checkbox") {
      checkbox = child as HTMLInputElement;
    } else if (tag === "details") {
      details = child;
    } else if (!firstContentEl && (tag === "p" || tag === "span")) {
      firstContentEl = child;
    }
  }

  let markerWidth = marker.length;
  if (checkbox) {
    marker = checkbox.checked ? "* [x] " : "* [ ] ";
    // For child indentation, use bullet width (2), not full checkbox marker width
    markerWidth = 2;
  }

  // A toggle item uses the summary paragraph as its marker line.
  const summary = details?.querySelector("summary");
  const inlineEl = details ? summary?.querySelector("p") : firstContentEl;
  const inlineContent = inlineEl
    ? escapeBlockStart(serializeBlockText(inlineEl, "html"))
    : "";

  // The marker line ends with a single `\n` so that consecutive list items
  // produce a "tight" list (no blank line between markers). Continuation
  // content within the item (nested lists, continuation paragraphs, other
  // blocks) injects its own spacing as needed.
  let result = ctx.indent + marker + inlineContent + "\n";

  // Serialize child content (nested lists, continuation paragraphs, etc.)
  const childIndent = ctx.indent + " ".repeat(markerWidth);
  const childCtx: SerializeContext = { indent: childIndent, inListItem: true };

  // For toggle items, also serialize children inside the details element
  if (details) {
    for (const child of Array.from(details.children)) {
      if (child === summary) {
        continue;
      }
      const childTag = child.tagName.toLowerCase();
      if (childTag === "p") {
        result += serializeListContinuation(child, childIndent);
      } else {
        result += serializeNode(child, childCtx);
      }
    }
  }

  for (const child of children) {
    const childTag = child.tagName.toLowerCase();

    // The marker line and task checkbox have already been handled.
    if (child === (details ?? firstContentEl) || childTag === "input") {
      continue;
    }

    // Nested lists and other block content
    if (childTag === "ul" || childTag === "ol") {
      // Nested list flows directly under the parent marker — no blank line.
      result += serializeNode(child, childCtx);
    } else if (childTag === "p") {
      result += serializeListContinuation(child, childIndent);
    } else {
      // Other block-level children (code blocks, blockquotes, etc.) already
      // emit their own separating newlines; prefix with a blank line so they
      // are recognized as separate blocks.
      result += "\n" + serializeNode(child, childCtx);
    }
  }

  return result;
}

function serializeListContinuation(el: Element, indent: string): string {
  // Separate the paragraph from the marker line and keep every line in the item.
  const content = escapeBlockStart(serializeBlockText(el)).replaceAll(
    "\n",
    "\n" + indent,
  );
  return "\n" + indent + content + "\n";
}

// ─── Table Serializer ────────────────────────────────────────────────────────

function serializeTable(el: HTMLElement, ctx: SerializeContext): string {
  let colCount =
    el.querySelector("colgroup")?.querySelectorAll("col").length ?? 0;
  let hasHeader = false;

  // Build a grid to handle colspan/rowspan, leaving gaps for missing cells.
  const rows: string[][] = [];

  el.querySelectorAll("tr").forEach((tr, rowIdx) => {
    const row = (rows[rowIdx] ??= []);
    const cellElements = tr.querySelectorAll("th, td");
    let gridCol = 0;

    cellElements.forEach((cell) => {
      // Find next empty column in this row
      while (row[gridCol] !== undefined) {
        gridCol++;
      }

      if (rowIdx === 0 && cell.tagName.toLowerCase() === "th") {
        hasHeader = true;
      }

      const content = serializeBlockText(cell, "table")
        .trim()
        .replaceAll("|", "\\|");
      const colspan = parseInt(cell.getAttribute("colspan") || "1", 10);
      const rowspan = parseInt(cell.getAttribute("rowspan") || "1", 10);

      // Fill the grid
      for (let r = 0; r < rowspan; r++) {
        for (let c = 0; c < colspan; c++) {
          const spanRow = (rows[rowIdx + r] ??= []);
          spanRow[gridCol + c] = r === 0 && c === 0 ? content : "";
        }
      }

      gridCol += colspan;
    });

    colCount = Math.max(colCount, row.length);
  });

  if (rows.length === 0) {
    return "";
  }

  // Use minimum of 10 to match remark output.
  const colWidths: number[] = [];
  for (let c = 0; c < colCount; c++) {
    let maxWidth = 10;
    for (const row of rows) {
      maxWidth = Math.max(maxWidth, row[c]?.length ?? 0);
    }
    colWidths.push(maxWidth);
  }

  const header = hasHeader ? rows[0] : [];
  const separator = colWidths.map((width) => "-".repeat(width));
  let result = ctx.indent + formatTableRow(header, colWidths) + "\n";
  result += ctx.indent + formatTableRow(separator, colWidths) + "\n";
  for (let r = hasHeader ? 1 : 0; r < rows.length; r++) {
    result += ctx.indent + formatTableRow(rows[r], colWidths) + "\n";
  }

  return result + "\n";
}

function formatTableRow(cells: string[], colWidths: number[]): string {
  const parts = colWidths.map((width, column) => {
    const cell = cells[column] ?? "";
    return " " + cell.padEnd(width) + " ";
  });
  return "|" + parts.join("|") + "|";
}

// ─── Media Serializers ───────────────────────────────────────────────────────

function formatImageLink(label: string, src: string): string {
  // Old bare media destinations wrote backslashes literally. Use the angle
  // form when escaping a new destination so the importer can distinguish it.
  const destination = formatLinkDestination(src, /[\\()]/.test(src));
  return `![${label.replace(/[\\[\]]/g, "\\$&")}](${destination})`;
}

function serializeImage(el: HTMLElement, ctx: SerializeContext): string {
  const src = el.getAttribute("src") || "";
  const alt = el.getAttribute("alt") || "";
  // Empty placeholder — preserve the block-level break, matching how
  // serializeParagraph/serializeHeading emit `\n\n` for empty content.
  if (!src) {
    return "\n\n";
  }
  return ctx.indent + formatImageLink(alt, src) + "\n\n";
}

function serializeVideo(el: HTMLElement, ctx: SerializeContext): string {
  const { src, name } = readVideoAttributes(el);
  if (!src) {
    return "\n\n";
  }
  return ctx.indent + formatImageLink(name, src) + "\n\n";
}

function readVideoAttributes(el: Element) {
  return {
    src: el.getAttribute("src") || el.getAttribute("data-url") || "",
    name: el.getAttribute("data-name") || el.getAttribute("title") || "",
  };
}

function serializeAudio(el: HTMLElement, ctx: SerializeContext): string {
  const src = el.getAttribute("src") || "";
  if (!src) {
    return "\n\n";
  }
  // Audio has no markdown syntax, so emit raw HTML. The markdown parser
  // passes <audio> blocks through verbatim and BlockNote's audio block parser
  // recognizes them, giving a clean round-trip.
  return (
    ctx.indent + `<audio src="${escapeHtmlAttr(src)}" controls></audio>\n\n`
  );
}

function serializeEmbed(el: HTMLElement, ctx: SerializeContext): string {
  const src = el.getAttribute("src") || "";
  if (!src) {
    return "\n\n";
  }
  return ctx.indent + `[](${formatLinkDestination(src)})\n\n`;
}

function serializeFigure(el: HTMLElement, ctx: SerializeContext): string {
  const img = el.querySelector("img");
  const video = el.querySelector("video");
  const audio = el.querySelector("audio");
  const link = el.querySelector("a");

  const figcaption = el.querySelector("figcaption");
  const captionText = figcaption?.textContent?.trim() || "";

  if (img) {
    return serializeMediaFigure(
      "img",
      img.getAttribute("src") || "",
      img.getAttribute("alt") || "",
      captionText,
      ctx,
    );
  }
  if (video) {
    const { src, name } = readVideoAttributes(video);
    return serializeMediaFigure("video", src, name, captionText, ctx);
  }
  if (audio) {
    return serializeMediaFigure(
      "audio",
      audio.getAttribute("src") || "",
      "",
      captionText,
      ctx,
    );
  }
  const linkFigure = parseLinkFigure(el);
  if (linkFigure) {
    return serializeMediaFigure(
      "a",
      linkFigure.url,
      linkFigure.name || linkFigure.url,
      linkFigure.caption,
      ctx,
    );
  }
  if (link) {
    return serializeBlockLink(link as HTMLElement, ctx);
  }
  return "";
}

function serializeMediaFigure(
  kind: "img" | "video" | "audio" | "a",
  src: string,
  descriptor: string,
  captionText: string,
  ctx: SerializeContext,
): string {
  if (!src) {
    return "";
  }

  // No caption + has a markdown shorthand → use it.
  if (!captionText && (kind === "img" || kind === "video")) {
    return ctx.indent + formatImageLink(descriptor, src) + "\n\n";
  }

  // The descriptor (alt / data-name) is dropped when it duplicates the
  // caption text; otherwise on round-trip both `name` and `caption` would
  // get set to the same string (BlockNote's HTML exporter writes alt =
  // name || caption, so a caption-only image has alt === figcaption text).
  const showDescriptor = descriptor && descriptor !== captionText;
  const descAttr = !showDescriptor
    ? ""
    : kind === "img"
      ? ` alt="${escapeHtmlAttr(descriptor)}"`
      : kind === "video"
        ? ` data-name="${escapeHtmlAttr(descriptor)}"`
        : "";

  const tag =
    kind === "img"
      ? `<img${descAttr} src="${escapeHtmlAttr(src)}">`
      : kind === "a"
        ? `<a href="${escapeHtmlAttr(src)}">${escapeHtmlText(descriptor)}</a>`
        : `<${kind} src="${escapeHtmlAttr(src)}"${descAttr} controls></${kind}>`;

  // A line feed is a character reference, so that the figure stays on one
  // line: an empty line in the caption would end the HTML block in markdown.
  const captionPart = captionText
    ? `<figcaption>${escapeHtmlText(captionText).replace(/\n/g, "&#10;")}</figcaption>`
    : "";
  return ctx.indent + `<figure>${tag}${captionPart}</figure>\n\n`;
}

function escapeHtmlAttr(value: string): string {
  return escapeHtmlText(value).replace(/"/g, "&quot;");
}

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function serializeBlockLink(el: HTMLElement, ctx: SerializeContext): string {
  const href = el.getAttribute("href") || "";
  const plainText = el.textContent?.trim() || "";
  const text = escapeMarkdownText(plainText, false);
  if (!href) {
    return ctx.indent + text + "\n\n";
  }
  return ctx.indent + formatLink(text, href, plainText) + "\n\n";
}

/**
 * Render a link, mirroring the remark-stringify behavior from
 * TypeCellOS/BlockNote#2661: when the link label equals the URL (or is
 * empty), emit the bare URL so that pasting the link into another input
 * produces a valid href instead of `<url>`-autolink brackets or redundant
 * `[url](url)` markup. Otherwise emit `[text](url)` with the URL escaped so
 * a `)` inside the URL does not prematurely close the destination.
 */
function formatLink(
  text: string,
  href: string,
  plainText: string | null,
): string {
  if (!text) {
    return href;
  }
  if (plainText === href) {
    const autolink = parseAutolinkLiteral(href);
    if (
      !AUTOLINK_PREFIX.test(href) ||
      (autolink?.href === href && autolink.value === href)
    ) {
      return href;
    }
  }
  const label = text.endsWith("\\")
    ? text.replace(/(?<!\\)\\+$/, "$&$&")
    : text;
  return `[${label}](${formatLinkDestination(href)})`;
}

function serializeDetails(el: HTMLElement, ctx: SerializeContext): string {
  // Toggle heading or toggle list item
  const summary = el.querySelector("summary");
  if (!summary) {
    return serializeChildren(el, ctx);
  }

  // Check if summary contains a heading
  const heading = summary.querySelector("h1, h2, h3, h4, h5, h6");
  if (heading) {
    let result = serializeHeading(heading as HTMLElement, ctx);
    // Also serialize non-summary children of details
    for (const child of Array.from(el.children)) {
      if (child !== summary) {
        result += serializeNode(child, ctx);
      }
    }
    return result;
  }

  // Otherwise serialize the summary content
  return serializeChildren(summary, ctx);
}

// ─── Inline Content Serializer ───────────────────────────────────────────────

function serializeInlineContent(el: Element, inTable = false): string {
  let result = "";

  mergeAdjacentEmphasis(el);

  for (const child of Array.from(el.childNodes)) {
    if (child.nodeType === 3 /* Node.TEXT_NODE */) {
      const text = child.textContent || "";
      result += escapeMarkdownText(text, inTable);
    } else if (child.nodeType === 1 /* Node.ELEMENT_NODE */) {
      const childEl = child as HTMLElement;
      const tag = childEl.tagName.toLowerCase();
      const emphasis = emphasisDelimiter(tag);
      if (emphasis) {
        result += wrapWithDelimiter(
          serializeInlineContent(childEl, inTable),
          emphasis,
        );
        continue;
      }

      switch (tag) {
        case "s":
        case "del":
          result += wrapWithDelimiter(
            serializeInlineContent(childEl, inTable),
            "~~",
          );
          break;
        case "code":
          result += serializeCodeSpan(childEl.textContent ?? "");
          break;
        case "a": {
          const href = childEl.getAttribute("href") || "";
          const text = serializeInlineContent(childEl, inTable);
          const plainText = childEl.childElementCount
            ? null
            : childEl.textContent;
          const { leading, content, trailing } = splitBoundaryWhitespace(text);
          if (!content) {
            result += formatLink(text, href, plainText);
            break;
          }
          const label =
            plainText && leading && trailing && AUTOLINK_PREFIX.test(href)
              ? plainText.trim()
              : plainText;
          result += leading + formatLink(content, href, label) + trailing;
          break;
        }
        case "br":
          result += HARD_BREAK;
          break;
        case "math": {
          // Inline math — emit its LaTeX source as a math span. Collapsed to
          // a single line, as $...$ spans cannot contain newlines.
          const latex = extractMathLatexSource(childEl)
            .split("\n")
            .map((line) => line.trim())
            .join(" ");
          result += `$${latex}$`;
          break;
        }
        case "img": {
          const src = childEl.getAttribute("src") || "";
          const alt = childEl.getAttribute("alt") || "";
          result += formatImageLink(alt, src);
          break;
        }
        case "video": {
          const { src, name } = readVideoAttributes(childEl);
          result += formatImageLink(name, src);
          break;
        }
        case "input":
          // Checkbox in task list — handled at block level
          break;
        default:
          // Strip the tag and keep the content (e.g. spans and underlines).
          result += serializeInlineContent(childEl, inTable);
          break;
      }
    }
  }

  return result;
}

// Merge siblings in the temporary export DOM before serializing their children.
// Adjacent italics (`<em><s>a</s></em><em>b</em>`) merge into `*~~a~~b*`
// instead of the ambiguous `*~~a~~**b*`. A single bold-italic text run sitting
// directly between two runs with the same emphasis keeps that shared style
// outside, e.g. `<em>Read </em><strong><em>this</em></strong><em>, please.</em>`
// -> `*Read **this**, please.*`.
function mergeAdjacentEmphasis(parent: Element) {
  for (const element of Array.from(parent.children)) {
    const previous = element.previousElementSibling;
    if (!previous || previous !== element.previousSibling) {
      continue;
    }
    const shared = emphasisDelimiter(previous.localName);
    const outer = emphasisDelimiter(element.localName);
    if (shared === "*" && outer === "*") {
      appendChildren(previous, element);
      continue;
    }

    const nested = element.firstElementChild;
    const next = element.nextElementSibling;
    if (
      !shared ||
      !outer ||
      !nested ||
      element.childNodes.length !== 1 ||
      !next ||
      next !== element.nextSibling ||
      emphasisDelimiter(next.localName) !== shared ||
      !isNonBlankText(previous.lastChild) ||
      !isNonBlankText(next.firstChild)
    ) {
      continue;
    }
    const inner = emphasisDelimiter(nested.localName);
    const text = nested.firstChild;
    if (
      !inner ||
      inner === outer ||
      !isNonBlankText(text) ||
      text !== nested.lastChild
    ) {
      continue;
    }
    if (shared === outer) {
      appendChildren(previous, element);
    } else {
      element.replaceChildren(text);
      previous.append(element);
    }
    appendChildren(previous, next);
  }
}

function appendChildren(target: Element, source: Element) {
  while (source.firstChild) {
    target.append(source.firstChild);
  }
  source.remove();
}

function isNonBlankText(node: ChildNode | null): node is Text {
  return node?.nodeType === 3 && /\S/.test(node.nodeValue ?? "");
}

function emphasisDelimiter(tag: string) {
  switch (tag) {
    case "em":
    case "i":
      return "*";
    case "strong":
    case "b":
      return "**";
    default:
      return undefined;
  }
}

function serializeCodeSpan(text: string): string {
  if (!text) {
    return "";
  }
  // Markdown code spans normalize line endings to spaces. Do it here so the
  // surrounding block serializer can handle only actual Markdown line breaks.
  const code = text.replace(/\r\n?|\n/g, " ");
  let delimiterLength = 1;
  for (const [run] of code.matchAll(/`+/g)) {
    delimiterLength = Math.max(delimiterLength, run.length + 1);
  }
  const delimiter = "`".repeat(delimiterLength);
  // Separate edge backticks from the delimiter. Also pad both ends when the
  // parser would otherwise strip an existing space from each end.
  const needsPadding =
    code.startsWith("`") ||
    code.endsWith("`") ||
    (code.startsWith(" ") && code.endsWith(" ") && /[^ ]/.test(code));
  return `${delimiter}${needsPadding ? ` ${code} ` : code}${delimiter}`;
}

/**
 * Escape literal inline punctuation before joining it with syntax generated
 * by other nodes. Double preceding backslashes so they remain literal.
 */
function escapeMarkdownText(text: string, inTable: boolean): string {
  const escaped = text
    .replace(
      /(?<!\\)(\\*)([`*_~[\]]|<(?=[A-Za-z/!?]))/g,
      (_, backslashes: string, punctuation: string) =>
        `${backslashes}${backslashes}\\${punctuation}`,
    )
    // A bare autolink would consume the new escapes as part of the URL.
    // Escape the prefix punctuation so an unlinked URL remains plain text.
    .replace(
      /\b(https?:(?=\/\/)|www\.)([^\s<>]+)/gi,
      (url, prefix: string, rest: string) =>
        /\\[_~]/.test(rest) ? `${prefix.replace(/[:.]$/, "\\$&")}${rest}` : url,
    );
  // The table layer adds one more escape before the pipe. An odd run keeps
  // the pipe in the cell, leaving the inline parser to read these backslashes.
  return inTable ? escaped.replace(/\\+(?=\|)/g, "$&$&") : escaped;
}

/**
 * Keep backslash-newline in ordinary prose. Use `<br>` in single-line contexts
 * (headings, list markers, and table cells), at block edges, after a literal
 * backslash, or before text that could open a new Markdown block.
 */
function serializeBlockText(
  el: Element,
  breakStyle: "native" | "html" | "table" = "native",
): string {
  const content = serializeInlineContent(el, breakStyle === "table");
  if (!content.includes(HARD_BREAK)) {
    return content;
  }

  const lines = content.split("\n");
  const last = lines.length - 1;
  // A suffix of breaks and horizontal whitespace has no following prose.
  let trailingBreak = last;
  if (/^[ \t]*$/.test(lines[last])) {
    while (trailingBreak > 0 && lines[trailingBreak - 1].endsWith("\\")) {
      trailingBreak--;
      if (!/^[ \t]*\\+$/.test(lines[trailingBreak])) {
        break;
      }
    }
    if (trailingBreak < last) {
      lines[last] = "";
    }
  }

  let leading = true;
  let result = "";
  for (let i = 0; i < last; i++) {
    const line = lines[i];
    leading &&= line === "\\";
    if (
      line.endsWith("\\") &&
      (breakStyle !== "native" ||
        leading ||
        i >= trailingBreak ||
        line.endsWith("\\\\") ||
        /^[ \t]/.test(lines[i + 1]) ||
        couldStartMarkdownBlock(lines[i + 1]))
    ) {
      // Double any literal backslashes so they do not escape the tag's `<`.
      result += line.replace(
        /(?<!\\)\\+$/,
        (run) => "\\".repeat(2 * (run.length - 1)) + "<br>",
      );
    } else {
      result += line + "\n";
    }
  }
  return result + lines[last];
}

function couldStartMarkdownBlock(line: string): boolean {
  // Headings (including Setext), quotes, tables, HTML, and code fences.
  if (/^[ \t]*(?:[#>=|<]|`{3}|~{3})/.test(line)) {
    return true;
  }
  // List markers and possible thematic breaks.
  return /^[ \t]*(?:(?:[-*+]|\d+[.)])(?:[ \t]|$)|(?:[-*_][ \t]*){3})/.test(
    line,
  );
}

/**
 * Escape a marker at the start of a block's text that would open a quote, ATX
 * heading, list item or thematic break, such as `>10%` or `2024. Revenue`.
 * Inline escaping already covers the other markers, such as `*`, `_` and
 * backticks. The lines after a hard break use `<br>` instead (see
 * `couldStartMarkdownBlock`).
 */
function escapeBlockStart(text: string): string {
  // Check past any indentation: the importer has no indented code blocks,
  // and the export trims the indentation of the first block.
  const content = text.replace(/^[ \t]*/, "");
  const indentLength = text.length - content.length;

  // Escape the delimiter of an ordered list marker (`2024\.`).
  const orderedMarker = /^\d+[.)](?=[ \t]|$)/.exec(content);
  if (orderedMarker) {
    const delimiterIndex = indentLength + orderedMarker[0].length - 1;
    return text.slice(0, delimiterIndex) + "\\" + text.slice(delimiterIndex);
  }

  // Quotes, headings, bullets and thematic breaks escape their first character.
  if (
    content.startsWith(">") ||
    /^#{1,6}(?:[ \t]|$)/.test(content) ||
    /^[-+](?:[ \t]|$)/.test(content) ||
    /^(?:-[ \t]*){3,}$/.test(content)
  ) {
    return text.slice(0, indentLength) + "\\" + content;
  }

  return text;
}
