import {
  BlockFromConfig,
  type BlockSchema,
  type BlockTableContent,
  BlockFromConfigNoChildren,
  BlockMapping,
  createPageBreakBlockConfig,
  DefaultBlockSchema,
  DefaultProps,
  type InlineContentSchema,
  mapTableCell,
  PlainContent,
  type StyleSchema,
  type TableCellProps,
  type TableContent,
} from "@blocknote/core";
import type { blockTable } from "@blocknote/core/blocks/block-table";
import { multiColumnSchema } from "@blocknote/xl-multi-column";
import { Fragment } from "react";
import { ODTExporter } from "../odtExporter.js";
import { keyODTNodes } from "../util/keyODTNodes.js";

type BSchema = DefaultBlockSchema & {
  blockTable: typeof blockTable.config;
  pageBreak: ReturnType<typeof createPageBreakBlockConfig>;
} & typeof multiColumnSchema.blockSchema;

const codeMapping = (
  block: BlockFromConfigNoChildren<BSchema["codeBlock"], any, any>,
) => {
  // Code blocks hold plain content: at most a single unstyled text item.
  const [textItem, ...excessItems] = block.content as PlainContent;
  if (excessItems.length > 0 || (textItem && !("text" in textItem))) {
    throw new Error("expected plain block content to be a single text item");
  }
  const textContent = textItem?.text ?? "";

  return (
    <text:p text:style-name="Codeblock">
      {...textContent.split("\n").map((line, index) => {
        return (
          <Fragment key={index}>
            {index !== 0 && <text:line-break />}
            {line}
          </Fragment>
        );
      })}
    </text:p>
  );
};

const getTabs = (nestingLevel: number) => {
  return Array.from({ length: nestingLevel }, (_, i) => <text:tab key={i} />);
};

const createParagraphStyle = (
  exporter: ODTExporter<any, any, any>,
  props: Partial<DefaultProps>,
  parentStyleName = "Standard",
  styleAttributes: Record<string, string> = {},
  paragraphStyleAttributes: Record<string, string> = {},
  textStyleAttributes: Record<string, string> = {},
) => {
  const paragraphStyles: Record<string, string> = {
    ...paragraphStyleAttributes,
  };
  const textStyles: Record<string, string> = { ...textStyleAttributes };

  if (props.textAlignment && props.textAlignment !== "left") {
    const alignmentMap = {
      left: "start",
      center: "center",
      right: "end",
      justify: "justify",
    };
    paragraphStyles["fo:text-align"] =
      alignmentMap[props.textAlignment as keyof typeof alignmentMap];
  }

  const backgroundColor =
    props.backgroundColor && props.backgroundColor !== "default"
      ? exporter.options.colors[props.backgroundColor]?.background
      : undefined;

  if (backgroundColor) {
    paragraphStyles["fo:background-color"] = backgroundColor;
  }

  if (props.textColor && props.textColor !== "default") {
    const color =
      exporter.options.colors[
        props.textColor as keyof typeof exporter.options.colors
      ]?.text ?? props.textColor;
    textStyles["fo:color"] = color;
  }

  if (
    !backgroundColor &&
    !Object.keys(styleAttributes).length &&
    !Object.keys(paragraphStyles).length &&
    !Object.keys(textStyles).length
  ) {
    return parentStyleName || "Standard";
  }

  return exporter.registerStyle((name) => (
    <style:style
      style:family="paragraph"
      style:name={name}
      style:parent-style-name={parentStyleName}
      {...styleAttributes}
    >
      {backgroundColor && (
        <loext:graphic-properties
          draw:fill="solid"
          draw:fill-color={backgroundColor}
        />
      )}
      {Object.keys(paragraphStyles).length > 0 && (
        <style:paragraph-properties {...paragraphStyles} />
      )}
      {Object.keys(textStyles).length > 0 && (
        <style:text-properties {...textStyles}></style:text-properties>
      )}
    </style:style>
  ));
};

const TABLE_CELL_PADDING_IN = 0.075;
const TABLE_CELL_BORDER_PT = 0.5;

const createTableCellStyle = (
  exporter: ODTExporter<any, any, any>,
  rich: boolean,
): ((cell: { props: TableCellProps }) => string) => {
  // To not create a new style for each cell within a table, we cache the styles based on unique cell properties
  const cellStyleCache = new Map<string, string>();

  return (cell) => {
    const key = `${cell.props.backgroundColor}-${cell.props.textColor}-${cell.props.textAlignment}`;

    if (cellStyleCache.has(key)) {
      return cellStyleCache.get(key)!;
    }

    const styleName = exporter.registerStyle((name) => (
      <style:style style:family="table-cell" style:name={name}>
        <style:table-cell-properties
          fo:border={`${TABLE_CELL_BORDER_PT}pt solid #000000`}
          style:writing-mode="lr-tb"
          fo:padding-top="0in"
          fo:padding-left={`${TABLE_CELL_PADDING_IN}in`}
          fo:padding-bottom="0in"
          fo:padding-right={`${TABLE_CELL_PADDING_IN}in`}
          fo:background-color={
            cell.props.backgroundColor !== "default" &&
            cell.props.backgroundColor
              ? (exporter.options.colors[cell.props.backgroundColor]
                  ?.background ??
                (rich ? cell.props.backgroundColor : undefined))
              : undefined
          }
          // TODO This is not applying because the children set their own colors
          fo:color={
            !rich && cell.props.textColor !== "default" && cell.props.textColor
              ? exporter.options.colors[cell.props.textColor]?.text
              : undefined
          }
        />
      </style:style>
    ));

    cellStyleCache.set(key, styleName);

    return styleName;
  };
};
const createTableStyle = (
  exporter: ODTExporter<any, any, any>,
  options: { width: number },
) => {
  const tableStyleName = exporter.registerStyle((name) => (
    <style:style style:family="table" style:name={name}>
      <style:table-properties
        table:align="left"
        style:writing-mode="lr-tb"
        style:width={`${options.width}pt`}
      />
    </style:style>
  ));

  return tableStyleName;
};

export function renderDefaultTable<
  B extends BlockSchema,
  I extends InlineContentSchema,
  S extends StyleSchema,
>(
  id: string,
  table: TableContent<I, S> | BlockTableContent<B, I, S>,
  exporter: ODTExporter<B, S, I>,
  availableWidth?: number,
) {
  if (table.type === "blockTableContent") {
    return renderTable(
      id,
      table,
      table.rows.map((row) => row.cells),
      exporter,
      async (cell, header, width) => {
        const content = await exporter.transformBlocks(cell.content, 0, width);
        const { textColor, textAlignment } = cell.props;
        return keyODTNodes(
          content.map((node) =>
            exporter.styleCellContent(node, {
              alignment:
                textAlignment === "right"
                  ? "end"
                  : textAlignment === "left"
                    ? undefined
                    : textAlignment,
              color:
                textColor === "default"
                  ? undefined
                  : (exporter.options.colors[textColor]?.text ?? textColor),
              bold: header,
            }),
          ),
        );
      },
      availableWidth,
    );
  }
  return renderTable(
    id,
    table,
    table.rows.map((row) => row.cells.map((cell) => mapTableCell(cell))),
    exporter,
    (cell) => (
      <text:p text:style-name="Standard">
        {keyODTNodes(exporter.transformInlineContent(cell.content))}
      </text:p>
    ),
    availableWidth,
  );
}

async function renderTable<Cell extends { props: TableCellProps }>(
  id: string,
  table: Pick<
    TableContent<InlineContentSchema>,
    "columnWidths" | "headerRows" | "headerCols"
  > & {
    type: "tableContent" | "blockTableContent";
  },
  rows: Cell[][],
  exporter: ODTExporter<any, any, any>,
  renderCell: (
    cell: Cell,
    header: boolean,
    width: number,
  ) => React.ReactNode | Promise<React.ReactNode>,
  availableWidth?: number,
) {
  const rich = table.type === "blockTableContent";
  const colCount =
    table.columnWidths.length ||
    Math.max(
      1,
      ...rows.map((cells) =>
        cells.reduce((n, cell) => n + (cell.props.colspan ?? 1), 0),
      ),
    );
  const explicitWidths = Array.from(
    { length: colCount },
    (_, col) => (table.columnWidths[col] ?? 0) * 0.75,
  );
  const explicitTotal = explicitWidths.reduce((sum, width) => sum + width, 0);
  const unsetCount = explicitWidths.filter((width) => !width).length;
  const defaultWidth =
    availableWidth === undefined || !unsetCount
      ? 90
      : Math.max(
          0.01,
          Math.min(90, (availableWidth - explicitTotal) / unsetCount),
        );
  const widths = explicitWidths.map((width) => width || defaultWidth);
  const tableStyleName = createTableStyle(exporter, {
    width: (rich || availableWidth !== undefined
      ? widths
      : widths.slice(0, table.columnWidths.length)
    ).reduce((sum, width) => sum + width, 0),
  });
  const getCellStyleName = createTableCellStyle(exporter, rich);
  const headerRows = rich ? (table.headerRows ?? 0) : 0;
  const headerCols = rich ? (table.headerCols ?? 0) : 0;

  // ODF requires a placeholder at every covered grid position.
  const coveredBelow = new Array<number>(colCount).fill(0);
  const renderedRows = [];
  for (const [rowIndex, cells] of rows.entries()) {
    const rowChildren: React.ReactNode[] = [];
    let nextCell = 0;
    for (let col = 0; col < colCount;) {
      if (coveredBelow[col] > 0) {
        coveredBelow[col]--;
        rowChildren.push(<table:covered-table-cell key={`cov-${col}`} />);
        col++;
        continue;
      }
      const cell = cells[nextCell++];
      if (!cell) {
        rowChildren.push(<table:table-cell key={`pad-${col}`} />);
        col++;
        continue;
      }
      const { colspan = 1, rowspan = 1 } = cell.props;
      const style = getCellStyleName(cell);
      const spanWidth = widths
        .slice(col, col + colspan)
        .reduce((sum, width) => sum + width, 0);
      // Subtract the horizontal padding and borders defined on the cell style.
      const contentWidth =
        spanWidth - 2 * (TABLE_CELL_PADDING_IN * 72 + TABLE_CELL_BORDER_PT);
      rowChildren.push(
        <table:table-cell
          key={`cell-${col}`}
          table:style-name={style}
          office:value-type={rich ? undefined : "string"}
          style:text-align-source={rich ? undefined : "fix"}
          style:paragraph-properties-text-align={
            rich ? undefined : cell.props.textAlignment
          }
          table:number-columns-spanned={colspan > 1 ? colspan : undefined}
          table:number-rows-spanned={rowspan > 1 ? rowspan : undefined}
        >
          {await renderCell(
            cell,
            rowIndex < headerRows || col < headerCols,
            contentWidth,
          )}
        </table:table-cell>,
      );
      for (let i = 0; i < colspan; i++) {
        if (i > 0) {
          rowChildren.push(<table:covered-table-cell key={`cov-${col + i}`} />);
        }
        coveredBelow[col + i] += rowspan - 1;
      }
      col += colspan;
    }
    renderedRows.push(
      <table:table-row key={rowIndex}>{rowChildren}</table:table-row>,
    );
  }
  const columns = widths.map((width, i) => {
    const style = exporter.registerStyle((name) => (
      <style:style style:name={name} style:family="table-column">
        <style:table-column-properties style:column-width={`${width}pt`} />
      </style:style>
    ));
    return <table:table-column table:style-name={style} key={i} />;
  });
  return (
    <table:table table:name={id} table:style-name={tableStyleName}>
      {headerCols > 0 && (
        <table:table-header-columns>
          {columns.slice(0, headerCols)}
        </table:table-header-columns>
      )}
      {columns.slice(headerCols)}
      {headerRows > 0 && (
        <table:table-header-rows>
          {renderedRows.slice(0, headerRows)}
        </table:table-header-rows>
      )}
      {renderedRows.slice(headerRows)}
    </table:table>
  );
}

const wrapWithLists = (
  content: React.ReactNode,
  level: number,
): React.ReactNode => {
  if (level <= 0) {
    return content;
  }
  return (
    <text:list>
      <text:list-item>{wrapWithLists(content, level - 1)}</text:list-item>
    </text:list>
  );
};

export const odtBlockMappingForDefaultSchema: BlockMapping<
  BSchema,
  any,
  any,
  React.ReactNode,
  React.ReactNode
> = {
  paragraph: (block, exporter, nestingLevel) => {
    const styleName = createParagraphStyle(
      exporter as ODTExporter<any, any, any>,
      block.props,
    );

    return (
      <text:p text:style-name={styleName}>
        {getTabs(nestingLevel)}
        {keyODTNodes(exporter.transformInlineContent(block.content))}
      </text:p>
    );
  },

  heading: (block, exporter, nestingLevel) => {
    const customStyleName = createParagraphStyle(
      exporter as ODTExporter<any, any, any>,
      block.props,
      "Heading_20_" + block.props.level,
    );
    const styleName = customStyleName;

    return (
      <text:h
        text:outline-level={`${block.props.level}`}
        text:style-name={styleName}
      >
        {getTabs(nestingLevel)}
        {keyODTNodes(exporter.transformInlineContent(block.content))}
      </text:h>
    );
  },

  quote: (block, exporter, nestingLevel) => {
    const customStyleName = createParagraphStyle(
      exporter as ODTExporter<any, any, any>,
      block.props,
      "Standard",
      {},
      {
        "fo:border-left": "2pt solid #7D797A",
        "fo:padding-left": "0.25in",
      },
      {
        "fo:color": "#7D797A",
      },
    );
    const styleName = customStyleName;

    return (
      <text:p text:style-name={styleName}>
        {getTabs(nestingLevel)}
        {keyODTNodes(exporter.transformInlineContent(block.content))}
      </text:p>
    );
  },

  /**
   * Note: we wrap each list item in it's own list element.
   * This is not the cleanest solution, it would be nicer to recognize subsequent
   * list items and wrap them in the same list element.
   *
   * However, Word DocX -> ODT export actually does the same thing, so
   * for now it seems reasonable.
   *
   * (LibreOffice does nicely wrap the list items in the same list element)
   */
  toggleListItem: (block, exporter) => (
    <text:p text:style-name="Standard">
      {"> "}
      {keyODTNodes(exporter.transformInlineContent(block.content))}
    </text:p>
  ),

  bulletListItem: (block, exporter, nestingLevel) => {
    const styleName = createParagraphStyle(
      exporter as ODTExporter<any, any, any>,
      block.props,
      "Standard",
      { "style:list-style-name": "WWNum1" },
    );
    return (
      <text:list text:style-name="WWNum1">
        <text:list-item>
          {wrapWithLists(
            <text:p text:style-name={styleName}>
              {keyODTNodes(exporter.transformInlineContent(block.content))}
            </text:p>,
            nestingLevel,
          )}
        </text:list-item>
      </text:list>
    );
  },

  numberedListItem: (block, exporter, nestingLevel, numberedListIndex) => {
    const styleName = createParagraphStyle(
      exporter as ODTExporter<any, any, any>,
      block.props,
    );
    // continue numbering from the previous list item if this is not the first item
    const continueNumbering = (numberedListIndex || 0) > 1 ? "true" : "false";

    return (
      <text:list
        text:style-name="No_20_List"
        text:continue-numbering={continueNumbering}
      >
        <text:list-item
          {...(continueNumbering === "false" && {
            "text:start-value": block.props.start,
          })}
        >
          {wrapWithLists(
            <text:p text:style-name={styleName}>
              {keyODTNodes(exporter.transformInlineContent(block.content))}
            </text:p>,
            nestingLevel,
          )}
        </text:list-item>
      </text:list>
    );
  },

  checkListItem: (block, exporter) => (
    <text:p text:style-name="Standard">
      {block.props.checked ? "☒ " : "☐ "}
      {keyODTNodes(exporter.transformInlineContent(block.content))}
    </text:p>
  ),

  pageBreak: async () => {
    return <text:p text:style-name="PageBreak" />;
  },

  divider: (block, exporter) => {
    const styleName = createParagraphStyle(
      exporter as ODTExporter<any, any, any>,
      block.props,
      "Standard",
      {},
      {
        "fo:border-top": "1pt solid #cccccc",
        "fo:margin-top": "11pt",
        "fo:margin-bottom": "12pt",
        "fo:padding-top": "0pt",
        "fo:padding-bottom": "0pt",
      },
    );

    return <text:p text:style-name={styleName} />;
  },

  column: {
    withChildren: (
      _block,
      exporter,
      _nestingLevel,
      _numberedListIndex,
      children,
    ) => {
      const ex = exporter as ODTExporter<any, any, any>;
      const style = ex.registerStyle((name) => (
        <style:style style:name={name} style:family="table-cell">
          <style:table-cell-properties
            style:writing-mode="lr-tb"
            fo:border="none"
            fo:padding-top="0in"
            fo:padding-left="0.075in"
            fo:padding-bottom="0in"
            fo:padding-right="0.075in"
          />
        </style:style>
      ));

      return (
        <table:table-cell table:style-name={style}>
          {keyODTNodes(children)}
        </table:table-cell>
      );
    },
  },
  columnList: {
    withChildren: (
      block,
      exporter,
      _nestingLevel,
      _numberedListIndex,
      children,
    ) => {
      const blockWithChildren = block as BlockFromConfig<
        {
          type: "columnList";
          content: "none";
          propSchema: Record<string, any>;
        },
        any,
        any
      >;
      const ex = exporter as ODTExporter<any, any, any>;
      const style = ex.registerStyle((name) => (
        <style:style style:name={name} style:family="table">
          <style:table-properties
            table:align="margins"
            style:writing-mode="lr-tb"
          />
        </style:style>
      ));

      return (
        <table:table table:name={block.id} table:style-name={style}>
          {(blockWithChildren.children || []).map((column, index) => {
            const style = ex.registerStyle((name) => (
              <style:style style:name={name} style:family="table-column">
                <style:table-column-properties
                  style:rel-column-width={`${column.props.width * 100}*`}
                />
              </style:style>
            ));

            return <table:table-column table:style-name={style} key={index} />;
          })}
          <table:table-row>{keyODTNodes(children)}</table:table-row>
        </table:table>
      );
    },
  },

  image: async (block, exporter) => {
    if (!block.props.url) {
      // An image without a URL is the editor's un-uploaded placeholder ("Add
      // image"), not document content - it exports as nothing. (The typst
      // exporter renders a labelled placeholder figure when a name is present;
      // this format has no placeholder rendering, so any url-less image is
      // omitted.)
      return <></>;
    }
    const odtExporter = exporter as ODTExporter<any, any, any>;

    const { path, mimeType, ...originalDimensions } =
      await odtExporter.registerPicture(block.props.url);
    const styleName = createParagraphStyle(
      exporter as ODTExporter<any, any, any>,
      block.props,
    );
    const width = block.props.previewWidth || originalDimensions.width;
    const height =
      (originalDimensions.height / originalDimensions.width) * width;
    const captionHeight = 20;
    const imageFrame = (
      <text:p text:style-name={block.props.caption ? "Caption" : styleName}>
        <draw:frame
          draw:style-name="Frame"
          style:rel-height="scale"
          svg:width={`${width}px`}
          svg:height={`${height}px`}
          style:rel-width={block.props.caption ? "100%" : `${width}px`}
          {...(!block.props.caption && {
            "text:anchor-type": "as-char",
          })}
        >
          <draw:image
            xlinkType="simple"
            xlinkShow="embed"
            xlinkActuate="onLoad"
            xlinkHref={path}
            draw:mime-type={mimeType}
          />
        </draw:frame>
        <text:line-break />
        <text:span text:style-name="Caption">{block.props.caption}</text:span>
      </text:p>
    );

    if (block.props.caption) {
      return (
        <text:p text:style-name={styleName}>
          <draw:frame
            draw:style-name="Frame"
            style:rel-height="scale"
            style:rel-width={`${width}px`}
            svg:width={`${width}px`}
            svg:height={`${height + captionHeight}px`}
            text:anchor-type="as-char"
          >
            <draw:text-box>{imageFrame}</draw:text-box>
          </draw:frame>
        </text:p>
      );
    }

    return imageFrame;
  },

  table: (block, exporter) =>
    renderDefaultTable(
      block.id,
      block.content,
      exporter as ODTExporter<any, any, any>,
    ),
  blockTable: (block, exporter) => {
    if (!(exporter instanceof ODTExporter)) {
      throw new Error("The ODT block table mapping requires ODTExporter");
    }
    return renderDefaultTable(block.id, block.content, exporter);
  },
  codeBlock: codeMapping,

  file: async (block, exporter) => {
    if (!block.props.url && !block.props.name) {
      // An un-uploaded media placeholder ("Add file") is an editing
      // affordance, not document content - it exports as nothing.
      return <></>;
    }
    return (
      <>
        <text:p style:style-name="Standard">
          {block.props.url ? (
            <text:a
              xlinkType="simple"
              text:style-name="Internet_20_link"
              office:target-frame-name="_top"
              xlinkShow="replace"
              xlinkHref={block.props.url}
            >
              <text:span text:style-name="Internet_20_link">
                {exporter.dictionary.open_file}
              </text:span>
            </text:a>
          ) : (
            exporter.dictionary.open_file
          )}
        </text:p>
        {block.props.caption && (
          <text:p text:style-name="Caption">{block.props.caption}</text:p>
        )}
      </>
    );
  },

  video: (block, exporter) => {
    if (!block.props.url && !block.props.name) {
      // An un-uploaded media placeholder is an editing affordance, not
      // document content - it exports as nothing.
      return <></>;
    }
    return (
      <>
        <text:p style:style-name="Standard">
          <text:a
            xlinkType="simple"
            text:style-name="Internet_20_link"
            office:target-frame-name="_top"
            xlinkShow="replace"
            xlinkHref={block.props.url}
          >
            <text:span text:style-name="Internet_20_link">
              {exporter.dictionary.open_video_file}
            </text:span>
          </text:a>
        </text:p>
        {block.props.caption && (
          <text:p text:style-name="Caption">{block.props.caption}</text:p>
        )}
      </>
    );
  },

  audio: (block, exporter) => {
    if (!block.props.url && !block.props.name) {
      // An un-uploaded media placeholder is an editing affordance, not
      // document content - it exports as nothing.
      return <></>;
    }
    return (
      <>
        <text:p style:style-name="Standard">
          <text:a
            xlinkType="simple"
            text:style-name="Internet_20_link"
            office:target-frame-name="_top"
            xlinkShow="replace"
            xlinkHref={block.props.url}
          >
            <text:span text:style-name="Internet_20_link">
              {exporter.dictionary.open_audio_file}
            </text:span>
          </text:a>
        </text:p>
        {block.props.caption && (
          <text:p text:style-name="Caption">{block.props.caption}</text:p>
        )}
      </>
    );
  },
};
