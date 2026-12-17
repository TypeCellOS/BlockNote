import { parseLinkFigure } from "../../../blocks/File/helpers/parse/parseLinkFigure.js";
import { detachedDoc } from "../../../util/detachedDoc.js";
import { parseAutolinkLiteral } from "../../parsers/markdown/autolink.js";
import { formatLinkDestination } from "./formatLinkDestination.js";
import { wrapWithDelimiter } from "./wrapWithDelimiter.js";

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
  nestListItemChildren(container);
  const result = serializeChildren(container, { indent: "" });
  return result.trim() + "\n";
}

/** A serialized hard break: a backslash at the end of the line. */
const HARD_BREAK = "\\\n";

// ─── List Item Children ──────────────────────────────────────────────────────

/**
 * The external HTML exporter puts only the nested lists at the start of the
 * children of a list item into its `<li>`. It puts the other children (for
 * example a paragraph) after the list, with a `data-nesting-level` attribute.
 * Markdown can nest these children in the list item, so move each one back
 * into its `<li>`. If they stay after the list, the markdown loses the
 * nesting.
 */
function nestListItemChildren(container: Element) {
  // Only a parent that has a nested block that is not a list item can have
  // children to move.
  const parents = new Set<Element>();
  for (const block of Array.from(
    container.querySelectorAll("[data-nesting-level]:not(li)"),
  )) {
    if (block.parentElement) {
      parents.add(block.parentElement);
    }
  }
  for (const parent of parents) {
    nestChildren(parent);
  }
}

/**
 * Take all the children of `parent` out, then put each one back in its place:
 * in the list item that is its parent, in the list before it (for a list that
 * the exporter split), or in `parent` again.
 */
function nestChildren(parent: Element) {
  // This is one pass that only removes the first child and appends. In jsdom
  // (on a server), the time to move a node grows with the number of nodes
  // before it, and each change of a parent updates its `childNodes` list if
  // code has read that list. Thus a move of each child from its position is
  // slow for a large document.
  const children: ChildNode[] = [];
  while (parent.firstChild) {
    children.push(parent.firstChild);
    parent.firstChild.remove();
  }
  for (const child of children) {
    if (child.nodeType !== 1 /* Node.ELEMENT_NODE */) {
      parent.append(child);
      continue;
    }
    const element = child as Element;
    const blocks = isListElement(element)
      ? splitListAtLevelChanges(element)
      : [element];
    for (const block of blocks) {
      const listItem = findParentListItem(parent, getNestingLevel(block));
      appendBlock(listItem ?? parent, block);
    }
  }
}

/**
 * The external HTML exporter adds a list item to the list before it, also if
 * that list is from the children of a list item and has a higher nesting
 * level. Returns the list in parts, split where the nesting level changes, so
 * that each part has one nesting level. The first part is the list itself.
 */
function splitListAtLevelChanges(list: Element): Element[] {
  const items = childElements(list);
  const levels = items.map((item) => getNestingLevel(item));
  const parts = [list];
  if (levels.every((level) => level === levels[0])) {
    return parts;
  }
  // As in `nestChildren`: take all the list items out, then append each one.
  list.textContent = "";
  items.forEach((item, index) => {
    if (index > 0 && levels[index] !== levels[index - 1]) {
      parts.push(list.ownerDocument.createElement(list.tagName));
    }
    parts[parts.length - 1].append(item);
  });
  return parts;
}

/**
 * Find the list item that is the parent of the next block of `parent`, for a
 * block with the given nesting level. This is the last list item with a lower
 * nesting level, in the list at the end of `parent` or in the nested lists at
 * its end. Returns `undefined` if `parent` does not end with a list, or if
 * the block is not a child of a list item of that list.
 */
function findParentListItem(
  parent: Element,
  level: number,
): Element | undefined {
  let listItem: Element | undefined;
  let list = parent.lastElementChild;
  while (list && isListElement(list)) {
    const lastItem: Element | null = list.lastElementChild;
    if (
      !lastItem ||
      lastItem.tagName !== "LI" ||
      getNestingLevel(lastItem) >= level
    ) {
      break;
    }
    listItem = lastItem;
    list = lastItem.lastElementChild;
  }
  return listItem;
}

/**
 * Append a block to its parent. The exporter split a list where the children
 * of a list item came between its list items. Without these children between
 * them, the two lists are one list again: join them, so that a numbered list
 * continues its numbers. A numbered list with its own start is a different
 * list (see `serializeList`).
 */
function appendBlock(parent: Element, block: Element) {
  const previous = parent.lastElementChild;
  if (
    previous &&
    isListElement(block) &&
    previous.tagName === block.tagName &&
    !block.hasAttribute("start")
  ) {
    while (block.firstChild) {
      previous.append(block.firstChild);
    }
  } else {
    parent.append(block);
  }
}

function isListElement(element: Element): boolean {
  return element.tagName === "UL" || element.tagName === "OL";
}

/**
 * The nesting level of a block in the external HTML. For a list, this is the
 * nesting level of its first list item. A block without the attribute, or
 * with a value that is not a number, has the nesting level 0.
 */
function getNestingLevel(element: Element): number {
  const block = isListElement(element) ? element.firstElementChild : element;
  const level = parseInt(block?.getAttribute("data-nesting-level") ?? "", 10);
  return Number.isNaN(level) ? 0 : level;
}

/** Returns the child elements of an element. */
function childElements(element: Element): Element[] {
  // A walk over the siblings is linear. In jsdom (on a server), the time of
  // each indexed access to `children` grows with the number of children, so
  // `Array.from(element.children)` is slow for an element with many children.
  const result: Element[] = [];
  for (
    let child = element.firstElementChild;
    child !== null;
    child = child.nextElementSibling
  ) {
    result.push(child);
  }
  return result;
}

interface SerializeContext {
  indent: string; // current indentation prefix for list nesting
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
  // Each line has the indent. In a list item, a line after a hard break is
  // not in the list item without it. An empty line stays empty.
  const lines = content
    .split("\n")
    .map((line) => (line ? ctx.indent + line : line));
  return lines.join("\n") + "\n\n";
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
  const innerCtx: SerializeContext = { indent: "" };
  for (const child of childElements(el)) {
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
    result = ctx.indent + "<!-- -->\n\n";
  }
  const items = childElements(el).filter(
    (child) => child.tagName.toLowerCase() === "li",
  );
  const startNum = ordered ? parseInt(el.getAttribute("start") || "1", 10) : 1;
  for (const [index, item] of items.entries()) {
    const marker = ordered ? `${startNum + index}. ` : "* ";
    result += serializeListItem(item, marker, ctx);
  }

  // Trailing blank line separates the list from the next block. For a list
  // that is nested in a list item, `serializeListItem` removes it.
  return result + "\n";
}

function serializeListItem(
  el: Element,
  marker: string,
  ctx: SerializeContext,
): string {
  let checkbox: HTMLInputElement | null = null;
  let details: Element | null = null;
  let firstContentEl: Element | null = null;

  for (const child of childElements(el)) {
    const tag = child.tagName.toLowerCase();
    if (tag === "input" && (child as HTMLInputElement).type === "checkbox") {
      checkbox = child as HTMLInputElement;
    } else if (tag === "details" && child === el.firstElementChild) {
      // The `<details>` of a toggle list item is the first child of the
      // `<li>`. A `<details>` after it is a child block (a toggle heading).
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
  const childCtx: SerializeContext = { indent: childIndent };

  // For toggle items, the children inside the details element come first
  const children = details
    ? [...childElements(details), ...childElements(el)]
    : childElements(el);
  let afterMarkerOrList = true;
  for (const child of children) {
    const childTag = child.tagName.toLowerCase();

    // The marker line, the summary and the task checkbox have already been
    // handled.
    if (
      child === (details ?? firstContentEl) ||
      child === summary ||
      childTag === "input"
    ) {
      continue;
    }

    // Each block serializer ends its block with a blank line. Remove it, so
    // that the list stays tight.
    const block = serializeNode(child, childCtx).replace(/\n+$/, "");
    if (block === "") {
      continue;
    }
    // A nested list flows directly under the marker line, and directly under
    // a nested list before it. Each other child needs a blank line before
    // it: without it, a parser reads the child as a part of the block before
    // it (a paragraph as more text, a list after raw HTML as more HTML). A
    // numbered list after a numbered list starts with a separator (see
    // `serializeList`), which also needs a blank line before it.
    const isList = childTag === "ul" || childTag === "ol";
    const startsWithSeparator =
      childTag === "ol" &&
      child.previousElementSibling?.tagName.toLowerCase() === "ol";
    const flows = isList && afterMarkerOrList && !startsWithSeparator;
    result += (flows ? "" : "\n") + block + "\n";
    afterMarkerOrList = isList;
  }

  return result;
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
      !/^(https?:\/\/|www\.)/i.test(href) ||
      (autolink?.href === href && autolink.value === href)
    ) {
      return href;
    }
  }
  return `[${text}](${formatLinkDestination(href)})`;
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
    for (const child of childElements(el)) {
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

  removeNewlineBeforeLineBreaks(el);
  mergeAdjacentItalicElements(el);

  for (const child of Array.from(el.childNodes)) {
    if (child.nodeType === 3 /* Node.TEXT_NODE */) {
      const text = child.textContent || "";
      result += escapeMarkdownText(text, inTable);
    } else if (child.nodeType === 1 /* Node.ELEMENT_NODE */) {
      const childEl = child as HTMLElement;
      const tag = childEl.tagName.toLowerCase();

      switch (tag) {
        case "strong":
        case "b":
          result += wrapWithDelimiter(
            serializeInlineContent(childEl, inTable),
            "**",
          );
          break;
        case "em":
        case "i":
          result += wrapWithDelimiter(
            serializeInlineContent(childEl, inTable),
            "*",
          );
          break;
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
          result += formatLink(text, href, plainText);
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

/**
 * Removes the newline at the end of the text that is directly before each
 * `<br>` child of the element. A `\r\n` in the text of a block is one line
 * break. In the external HTML, it is a `\r` at the end of a text node and
 * then a `<br>` (the `\n` is a hard break), and the HTML parse in
 * `htmlToMarkdown` reads the `\r` as a newline. Written before the hard
 * break, this newline is a second line break, and two of these pairs give a
 * blank line: the markdown parser then reads two blocks. The nodes are in the
 * serializer's own copy of the document, so the change has no other effect.
 */
function removeNewlineBeforeLineBreaks(parent: Element) {
  for (const child of Array.from(parent.children)) {
    if (child.tagName.toLowerCase() !== "br") {
      continue;
    }
    // The text can be at the end of a styled run or of inline code, as in
    // `<strong>a\r</strong><br>`. The search goes only into the node before
    // the `<br>`, so it does not leave the element.
    let node = child.previousSibling;
    while (node?.lastChild) {
      node = node.lastChild;
    }
    if (node?.nodeType === 3 /* Node.TEXT_NODE */) {
      node.textContent = (node.textContent || "").replace(/\n$/, "");
    }
  }
}

// Merge siblings in the temporary export DOM before serializing their children.
// This turns `<em><s>a</s></em><em>b</em>` into `*~~a~~b*` instead of the
// ambiguous `*~~a~~**b*`.
function mergeAdjacentItalicElements(parent: Element) {
  for (const element of Array.from(parent.children)) {
    const previous = element.previousElementSibling;
    if (
      previous &&
      previous === element.previousSibling &&
      isItalicElement(previous) &&
      isItalicElement(element)
    ) {
      previous.append(...Array.from(element.childNodes));
      element.remove();
    }
  }
}

function isItalicElement(element: Element): boolean {
  return element.localName === "em" || element.localName === "i";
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
