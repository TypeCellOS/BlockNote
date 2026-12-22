import { tableColumnCount } from "@blocknote/core";
import {
  BlockMapping,
  createPageBreakBlockConfig,
  DefaultBlockSchema,
  ExporterOptions,
  mapTableCell,
  StyledText,
  TableCellProps,
} from "@blocknote/core";
import type { blockTable } from "@blocknote/core/blocks/block-table";
import { multiColumnSchema } from "@blocknote/xl-multi-column";
import { TypstExporter } from "../typstExporter.js";
import { colorHex, PT, strLit, TOGGLE_CHEVRON } from "../util.js";

/** The props the media helpers read - a structural subset of the default
 * file-block props (the mapping's `BlockMapping` typing checks call sites). */
type MediaProps = {
  url?: string;
  caption?: string;
  name?: string;
  previewWidth?: number;
  textAlignment?: string;
};

/** Figure width from a media block's `previewWidth` (px -> pt), else 80%. */
function figureWidth(props: MediaProps): string {
  return props.previewWidth
    ? `${(props.previewWidth * PT).toFixed(1)}pt`
    : "80%";
}

/**
 * Render an image block that has no URL yet (nothing to embed) as a tagged
 * Figure with a placeholder body. PDF/UA requires every figure to have
 * non-empty alt text, so the caption/name fall back to a fixed label.
 */
function imagePlaceholderFigure(props: MediaProps): string {
  const caption = props.caption;
  const alt = caption || props.name || "Image";
  const captionArg = caption ? `, caption: [#${strLit(caption)}]` : "";
  return `#figure(rect(width: ${figureWidth(props)}, height: 3cm, fill: luma(235), stroke: 0.5pt + luma(180))${captionArg}, alt: ${strLit(alt)})`;
}

/**
 * Render a non-embeddable media block (video / audio / file) as a link to the
 * source, with the caption beneath — mirroring the editor (and the react-pdf
 * exporter), which show an "Open …" link rather than the media itself. A link
 * with descriptive text is also better for PDF/UA than a blank rectangle.
 */
function mediaLink(props: MediaProps, fallback: string): string {
  const { url, caption, name } = props;
  // A block with neither a URL nor a name is the editor's un-uploaded
  // placeholder ("Add file"), an editing affordance rather than document
  // content - it exports as nothing.
  if (!url && !name) {
    return "";
  }
  const label = name || fallback;
  const main = url
    ? `#link(${strLit(url)})[#${strLit(label)}]`
    : `#${strLit(label)}`;
  return caption
    ? `${main}#linebreak()#text(size: 9.6pt, fill: luma(110))[#${strLit(
        caption,
      )}]`
    : main;
}

/**
 * Render an image block as a tagged Figure containing the *real* embedded
 * image. The bytes are resolved + registered as a Typst shadow file by the
 * exporter and referenced here by virtual path. A URL that fails to resolve
 * is an environment failure and fails the export loudly (the throw from
 * `resolveFile` propagates) — see the error-handling conventions in
 * AGENTS.md; only an image with no URL at all renders a placeholder.
 */
async function imageFigure(
  props: MediaProps,
  exporter: TypstExporter<any, any, any>,
): Promise<string> {
  const { url, caption, name } = props;
  // Same rule as `mediaLink`: a block with neither a URL nor a name is the
  // editor's un-uploaded placeholder ("Add image"), an editing affordance
  // rather than document content - it exports as nothing.
  if (!url && !name) {
    return "";
  }
  if (!url) {
    return imagePlaceholderFigure(props);
  }
  const alt = caption || props.name || url;
  const path = await exporter.registerImage(url);
  const captionArg = caption ? `, caption: [#${strLit(caption)}]` : "";
  // Typst figures ignore an *outer* `align`; the mechanism that works
  // (typst PR #4276) is `show figure: set align(...)`, scoped per image —
  // this aligns the image and its caption together, defaulting to left.
  const a = props.textAlignment;
  const align = a === "center" || a === "right" ? a : "left";
  return `#[#show figure: set align(${align}); #figure(image(${strLit(
    path,
  )}, width: ${figureWidth(props)})${captionArg}, alt: ${strLit(alt)})]`;
}

type RenderedTableCell = { props: TableCellProps; body: string };

function renderTable(
  rows: RenderedTableCell[][],
  {
    columnWidths,
    headerRows = 0,
    headerCols = 0,
  }: {
    columnWidths: (number | undefined)[];
    headerRows?: number;
    headerCols?: number;
  },
  exporter: { options: ExporterOptions },
): string {
  const count = tableColumnCount(rows);
  const widths = columnWidths?.length
    ? Array.from({ length: count }, (_, index) => {
        const width = columnWidths[index];
        return width !== undefined && width > 0 && Number.isFinite(width)
          ? `${(width * PT).toFixed(1)}pt`
          : "auto";
      })
    : undefined;
  // Typst needs a tuple even for one explicit track. When widths are
  // absent, count logical tracks, including columns covered by a merge.
  const columns = widths?.length
    ? `(${widths.join(", ")}${widths.length === 1 ? "," : ""})`
    : String(count);

  const coveredUntil: number[] = [];
  let nativeHeaderRows = 0;
  let spanEnd = 0;
  const renderedRows = rows.map((cells, row) => {
    let col = 0;
    const rendered = cells.map(({ props, body }) => {
      // The supplied cells omit tracks occupied by earlier row spans.
      while ((coveredUntil[col] ?? 0) > row) {
        col++;
      }
      const { colspan = 1, rowspan = 1 } = props;
      const isHeader = row < headerRows || col < headerCols;
      if (rowspan > 1) {
        for (let track = col; track < col + colspan; track++) {
          coveredUntil[track] = row + rowspan;
        }
        spanEnd = Math.max(spanEnd, row + rowspan);
      }
      col += colspan;

      const text = colorHex(exporter, props.textColor, "text");
      if (text) {
        body = `#text(fill: rgb("${text}"))[${body}]`;
      }
      if (isHeader) {
        body = `#strong[${body}]`;
      }
      if (props.textAlignment === "justify") {
        body = `#set par(justify: true)\n${body}`;
      }
      const args: string[] = [];
      if (colspan > 1) {
        args.push(`colspan: ${colspan}`);
      }
      if (rowspan > 1) {
        args.push(`rowspan: ${rowspan}`);
      }
      const fill = colorHex(exporter, props.backgroundColor, "background");
      if (fill) {
        args.push(`fill: rgb("${fill}")`);
      }
      if (props.textAlignment === "center" || props.textAlignment === "right") {
        args.push(`align: ${props.textAlignment}`);
      }
      return args.length
        ? `table.cell(${args.join(", ")})[${body}]`
        : `[${body}]`;
    });
    // Typst lays cells out sequentially. Fill only unoccupied trailing tracks
    // so the next row starts at its own first available column.
    for (; col < count; col++) {
      if ((coveredUntil[col] ?? 0) <= row) {
        rendered.push("[]");
      }
    }
    // A native header can repeat only up to a boundary crossed by no span.
    if (row < headerRows && spanEnd <= row + 1) {
      nativeHeaderRows = row + 1;
    }
    return rendered;
  });
  const headerCells = renderedRows.slice(0, nativeHeaderRows).flat();
  const lines = [
    ...(headerCells.length
      ? [`  table.header(${headerCells.join(", ")}),`]
      : []),
    ...renderedRows
      .slice(nativeHeaderRows)
      // An entirely occupied row has no new cells to pass to Typst.
      .filter((cells) => cells.length > 0)
      .map((cells) => `  ${cells.join(", ")},`),
  ];
  return `#table(\n  columns: ${columns},\n  stroke: 0.5pt + luma(200),\n  inset: 6pt,\n${lines.join(
    "\n",
  )}\n)`;
}

export const typstBlockMappingForDefaultSchema: BlockMapping<
  DefaultBlockSchema & {
    blockTable: typeof blockTable.config;
    pageBreak: ReturnType<typeof createPageBreakBlockConfig>;
  } & typeof multiColumnSchema.blockSchema,
  any,
  any,
  string,
  string
> = {
  // --- text blocks -> P / Hn / BlockQuote -------------------------------------
  // An empty paragraph is a blank line in the editor. Its mapping result must
  // not be empty - `applyBlockProps` drops the block wrapper for empty results
  // (so empty math/diagram blocks stay invisible) - so an empty string literal
  // stands in as the "blank line" content.
  paragraph: (block, exporter) =>
    exporter.transformInlineContent(block.content).join("") || '#""',

  heading: (block, exporter) =>
    `#heading(level: ${block.props.level ?? 1}, outlined: true)[${exporter
      .transformInlineContent(block.content)
      .join("")}]`,

  quote: (block, exporter) =>
    `#quote(block: true)[${exporter
      .transformInlineContent(block.content)
      .join("")}]`,

  // --- list items: return only the item BODY; transformBlocks groups runs of
  // consecutive items into a single Typst list()/enum() so the tag tree is a
  // proper L > LI structure. -------------------------------------------------
  bulletListItem: (block, exporter) =>
    exporter.transformInlineContent(block.content).join(""),
  numberedListItem: (block, exporter) =>
    exporter.transformInlineContent(block.content).join(""),
  checkListItem: (block, exporter) =>
    exporter.transformInlineContent(block.content).join(""),
  // toggle has no list semantics in PDF; render its label like a paragraph
  // (children are appended generically by transformBlocks).
  toggleListItem: (block, exporter) =>
    `${TOGGLE_CHEVRON}${exporter
      .transformInlineContent(block.content)
      .join("")}`,

  // --- code -> Code -----------------------------------------------------------
  codeBlock: (block) => {
    const text = (block.content as StyledText<any>[])
      .map((c) => c.text)
      .join("");
    const lang = block.props.language || "";
    return `#raw(${strLit(text)}, block: true, lang: ${strLit(lang)})`;
  },

  // --- structural -------------------------------------------------------------
  // Same weight and grey as the editor's divider (Block.css: 1px solid
  // rgb(125,121,122)).
  divider: () => `#line(length: 100%, stroke: 1pt + rgb("#7D797A"))`,
  pageBreak: () => `#pagebreak(weak: true)`,

  // A column only ever exists as a columnList's child (its config is
  // `placeable: "namedOnly"`), so rather than content it returns the
  // Typst *value* its parent needs: the width and the cell body. Typst takes
  // a grid's track sizes on the grid, not on the cell, so the width has to
  // reach the parent - the same reason the DOCX mapping hands its columnList
  // a width-carrying table cell.
  column: {
    withChildren: (
      block,
      _exporter,
      _nestingLevel,
      _numberedListIndex,
      children,
    ) =>
      `(width: ${block.props.width ?? 1}, body: [${(children ?? []).join("\n\n")}])`,
  },

  // Lays the columns out side-by-side as a Typst `grid`, assembled in Typst
  // code from the columns' (width, body) pairs so the fractional (`fr`)
  // tracks keep their relative sizes. `grid` is a layout primitive (not a
  // `table`), so it isn't tagged as a data table in the PDF. The trailing
  // comma matters: `(x)` in Typst is a parenthesized value, not a one-element
  // array.
  columnList: {
    withChildren: (
      _block,
      _exporter,
      _nestingLevel,
      _numberedListIndex,
      children,
    ) =>
      [
        `#{`,
        `  let cols = (`,
        ...(children ?? []).map((c) => `    ${c},`),
        `  )`,
        `  grid(columns: cols.map(c => c.width * 1fr), column-gutter: 1em, ..cols.map(c => c.body))`,
        `}`,
      ].join("\n"),
  },

  // --- media -> Figure + Alt --------------------------------------------------
  image: (block, exporter) =>
    imageFigure(
      block.props,
      exporter as unknown as TypstExporter<any, any, any>,
    ),
  video: (block) => mediaLink(block.props, "Open video file"),
  audio: (block) => mediaLink(block.props, "Open audio file"),
  file: (block) => mediaLink(block.props, "Open file"),

  // --- table -> Table > TR > (TH|TD) -----------------------------------------
  table: (block, exporter) => {
    const data = block.content;
    const rows = (data.rows ?? []).map(({ cells }) =>
      cells.map((cell) => {
        const { props, content } = mapTableCell(cell);
        return {
          props,
          body: exporter.transformInlineContent(content).join(""),
        };
      }),
    );
    return renderTable(rows, data, exporter);
  },
  blockTable: async (block, exporter, nestingLevel) => {
    if (!(exporter instanceof TypstExporter)) {
      throw new Error(
        "The Typst block table mapping requires a TypstExporter.",
      );
    }
    const data = block.content;
    const rows: RenderedTableCell[][] = [];
    for (const { cells } of data.rows) {
      const row: RenderedTableCell[] = [];
      for (const { props, content } of cells) {
        const blocks = await exporter.transformBlocks(
          content,
          nestingLevel + 1,
          "tableCell",
        );
        row.push({ props, body: blocks.join("\n\n") });
      }
      rows.push(row);
    }
    return renderTable(rows, data, exporter);
  },
};
