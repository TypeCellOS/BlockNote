import {
  BlockFromConfigNoChildren,
  BlockMapping,
  createPageBreakBlockConfig,
  DefaultBlockSchema,
  type ExporterOptions,
  mapTableCell,
  PlainContent,
  type TableCellProps,
} from "@blocknote/core";
import type { blockTable } from "@blocknote/core/blocks/block-table";
import { multiColumnSchema } from "@blocknote/xl-multi-column";
import {
  CodeBlock,
  dracula,
  Heading,
  Img,
  Link,
  PrismLanguage,
  Text,
} from "@react-email/components";
import { ReactEmailExporter } from "../reactEmailExporter.js";

// Define TextProps type based on React Email Text component
type TextProps = React.ComponentPropsWithoutRef<typeof Text>;

// Define the styles interface for configurable Text components
export interface ReactEmailTextStyles {
  paragraph?: Partial<TextProps>;
  bulletListItem?: Partial<TextProps>;
  toggleListItem?: Partial<TextProps>;
  numberedListItem?: Partial<TextProps>;
  checkListItem?: Partial<TextProps>;
  quote?: Partial<TextProps>;
  tableError?: Partial<TextProps>;
  tableCell?: Partial<TextProps>;
  caption?: Partial<TextProps>;
  heading1?: Partial<TextProps>;
  heading2?: Partial<TextProps>;
  heading3?: Partial<TextProps>;
  heading4?: Partial<TextProps>;
  heading5?: Partial<TextProps>;
  heading6?: Partial<TextProps>;
  codeBlock?: Partial<React.ComponentProps<typeof CodeBlock>>;
}

const defaultTextStyle: TextProps["style"] = {
  fontSize: 16,
  lineHeight: 1.5,
  margin: 3,
  minHeight: 24,
};

// Default styles for Text components
export const defaultReactEmailTextStyles = {
  paragraph: {
    style: defaultTextStyle,
  },
  bulletListItem: {
    style: defaultTextStyle,
  },
  toggleListItem: {
    style: defaultTextStyle,
  },
  numberedListItem: {
    style: defaultTextStyle,
  },
  checkListItem: {
    style: defaultTextStyle,
  },
  quote: {
    style: defaultTextStyle,
  },
  tableError: {
    style: defaultTextStyle,
  },
  tableCell: {
    style: defaultTextStyle,
  },
  caption: {
    style: defaultTextStyle,
  },
  heading1: {
    style: {
      fontSize: 48,
      margin: 3,
    },
  },
  heading2: {
    style: {
      fontSize: 36,
      margin: 3,
    },
  },
  heading3: {
    style: {
      fontSize: 24,
      margin: 3,
    },
  },
  heading4: {
    style: {
      fontSize: 20,
      margin: 3,
    },
  },
  heading5: {
    style: {
      fontSize: 18,
      margin: 3,
    },
  },
  heading6: {
    style: {
      fontSize: 16,
      margin: 3,
    },
  },
  codeBlock: {
    style: defaultTextStyle,
  },
} satisfies ReactEmailTextStyles;

type BSchema = DefaultBlockSchema & {
  blockTable: typeof blockTable.config;
  pageBreak: ReturnType<typeof createPageBreakBlockConfig>;
};

function EmailTable({
  columnWidths,
  children,
}: {
  columnWidths?: (number | undefined)[];
  children: React.ReactNode;
}) {
  const hasColumnWidths = columnWidths?.some(Boolean);
  return (
    <table
      style={{
        borderCollapse: "collapse",
        width: hasColumnWidths ? "auto" : "100%",
        margin: "16px 0",
        border: "1px solid #ddd",
        borderRadius: 4,
        overflow: "hidden",
      }}
      border={0}
      cellPadding={0}
      cellSpacing={0}
    >
      {hasColumnWidths && (
        <colgroup>
          {columnWidths?.map((columnWidth, index) => {
            const width = columnWidth || undefined;
            return <col key={index} width={width} style={{ width }} />;
          })}
        </colgroup>
      )}
      <tbody>{children}</tbody>
    </table>
  );
}

function EmailTableCell({
  cell,
  header,
  colors,
  textStyles,
  children,
}: {
  cell: TableCellProps;
  header?: "unscoped" | "row" | "col";
  colors: ExporterOptions["colors"];
  textStyles: ReactEmailTextStyles;
  children: React.ReactNode;
}) {
  const CellTag = header ? "th" : "td";
  return (
    <CellTag
      scope={header === "unscoped" ? undefined : header}
      style={{
        border: "1px solid #ddd",
        padding: "8px 12px",
        background:
          cell.backgroundColor !== "default"
            ? colors[cell.backgroundColor].background
            : "inherit",
        fontWeight: header ? "bold" : undefined,
        textAlign: cell.textAlignment || "left",
        color:
          cell.textColor !== "default"
            ? colors[cell.textColor].text
            : "inherit",
        ...defaultReactEmailTextStyles.tableCell.style,
        ...textStyles.tableCell?.style,
      }}
      colSpan={(cell.colspan ?? 1) > 1 ? cell.colspan : undefined}
      rowSpan={(cell.rowspan ?? 1) > 1 ? cell.rowspan : undefined}
    >
      {children}
    </CellTag>
  );
}

const codeMapping = (
  block: BlockFromConfigNoChildren<BSchema["codeBlock"], any, any>,
  language: PrismLanguage,
  textStyles: ReactEmailTextStyles,
) => {
  // Code blocks hold plain content: at most a single unstyled text item.
  const [textItem, ...excessItems] = block.content as PlainContent;
  if (excessItems.length > 0 || (textItem && !("text" in textItem))) {
    throw new Error("expected plain block content to be a single text item");
  }
  const textContent = textItem?.text ?? "";

  return (
    <CodeBlock
      code={textContent}
      fontFamily="'CommitMono', monospace"
      language={language}
      theme={dracula}
      {...textStyles.codeBlock}
      style={{
        ...defaultReactEmailTextStyles.codeBlock.style,
        ...textStyles.codeBlock?.style,
      }}
    />
  );
};

export const createReactEmailBlockMappingForDefaultSchema = (
  textStyles: ReactEmailTextStyles = defaultReactEmailTextStyles,
): BlockMapping<
  BSchema & typeof multiColumnSchema.blockSchema,
  any,
  any,
  React.ReactElement<any>,
  React.ReactElement<typeof Link> | React.ReactElement<HTMLSpanElement>
> => ({
  paragraph: (block, t) => {
    return (
      <Text
        {...textStyles.paragraph}
        style={{
          ...defaultReactEmailTextStyles.paragraph.style,
          ...textStyles.paragraph?.style,
        }}
      >
        {t.transformInlineContent(block.content)}
      </Text>
    );
  },
  bulletListItem: (block, t) => {
    // Return only the <li> for grouping in the exporter
    return (
      <Text
        {...textStyles.bulletListItem}
        style={{
          ...defaultReactEmailTextStyles.bulletListItem.style,
          ...textStyles.bulletListItem?.style,
        }}
      >
        {t.transformInlineContent(block.content)}
      </Text>
    );
  },
  toggleListItem: (block, t) => {
    // Return only the <li> for grouping in the exporter
    return (
      <Text
        {...textStyles.toggleListItem}
        style={{
          ...defaultReactEmailTextStyles.toggleListItem.style,
          ...textStyles.toggleListItem?.style,
        }}
      >
        {t.transformInlineContent(block.content)}
      </Text>
    );
  },
  numberedListItem: (block, t, _nestingLevel) => {
    // Return only the <li> for grouping in the exporter
    return (
      <Text
        {...textStyles.numberedListItem}
        style={{
          ...defaultReactEmailTextStyles.numberedListItem.style,
          ...textStyles.numberedListItem?.style,
        }}
      >
        {t.transformInlineContent(block.content)}
      </Text>
    );
  },
  checkListItem: (block, t) => {
    // Render a checkbox using inline SVG for better appearance in email
    // block.props.checked should be true/false
    const checked = block.props?.checked;
    const checkboxSvg = checked ? (
      <svg
        width="18"
        height="18"
        viewBox="0 0 18 18"
        style={{ display: "inline", verticalAlign: "middle", marginRight: 8 }}
      >
        <rect
          x="2"
          y="2"
          width="14"
          height="14"
          rx="3"
          fill="#4F8A10"
          stroke="#4F8A10"
          strokeWidth="2"
        />
        <polyline
          points="5,10 8,13 13,6"
          fill="none"
          stroke="#fff"
          strokeWidth="2"
        />
      </svg>
    ) : (
      <svg
        width="18"
        height="18"
        viewBox="0 0 18 18"
        style={{ display: "inline", verticalAlign: "middle", marginRight: 8 }}
      >
        <rect
          x="2"
          y="2"
          width="14"
          height="14"
          rx="3"
          fill="#fff"
          stroke="#888"
          strokeWidth="2"
        />
      </svg>
    );
    return (
      <Text
        {...textStyles.checkListItem}
        style={{
          ...defaultReactEmailTextStyles.checkListItem.style,
          ...textStyles.checkListItem?.style,
        }}
      >
        {checkboxSvg}
        <span>{t.transformInlineContent(block.content)}</span>
      </Text>
    );
  },
  heading: (block, t) => {
    return (
      <Heading
        as={`h${block.props.level as 1 | 2 | 3 | 4 | 5 | 6}`}
        {...textStyles[`heading${block.props.level as 1 | 2 | 3 | 4 | 5 | 6}`]}
        style={{
          ...defaultReactEmailTextStyles[
            `heading${block.props.level as 1 | 2 | 3 | 4 | 5 | 6}`
          ].style,
          ...textStyles[`heading${block.props.level as 1 | 2 | 3 | 4 | 5 | 6}`]
            ?.style,
        }}
      >
        {t.transformInlineContent(block.content)}
      </Heading>
    );
  },

  codeBlock: (block) =>
    codeMapping(block, block.props.language as PrismLanguage, textStyles),
  audio: (block, exporter) => {
    if (!block.props.url && !block.props.name) {
      // An un-uploaded media placeholder ("Add file") is an editing
      // affordance, not document content - it exports as nothing.
      return <></>;
    }
    // Audio icon SVG
    const icon = (
      <svg
        height="18"
        width="18"
        viewBox="0 0 24 24"
        fill="#4F8A10"
        style={{ display: "inline", verticalAlign: "middle" }}
      >
        <path d="M2 16.0001H5.88889L11.1834 20.3319C11.2727 20.405 11.3846 20.4449 11.5 20.4449C11.7761 20.4449 12 20.2211 12 19.9449V4.05519C12 3.93977 11.9601 3.8279 11.887 3.73857C11.7121 3.52485 11.3971 3.49335 11.1834 3.66821L5.88889 8.00007H2C1.44772 8.00007 1 8.44778 1 9.00007V15.0001C1 15.5524 1.44772 16.0001 2 16.0001ZM23 12C23 15.292 21.5539 18.2463 19.2622 20.2622L17.8445 18.8444C19.7758 17.1937 21 14.7398 21 12C21 9.26016 19.7758 6.80629 17.8445 5.15557L19.2622 3.73779C21.5539 5.75368 23 8.70795 23 12ZM18 12C18 10.0883 17.106 8.38548 15.7133 7.28673L14.2842 8.71584C15.3213 9.43855 16 10.64 16 12C16 13.36 15.3213 14.5614 14.2842 15.2841L15.7133 16.7132C17.106 15.6145 18 13.9116 18 12Z" />
      </svg>
    );
    const previewWidth =
      "previewWidth" in block.props
        ? (block.props as any).previewWidth
        : undefined;
    return (
      <div style={{ margin: "8px 0" }}>
        <FileLink
          url={block.props.url}
          name={block.props.name}
          defaultText={exporter.dictionary.open_audio_file}
          icon={icon}
        />
        <Caption
          caption={block.props.caption}
          width={previewWidth}
          textStyles={textStyles}
        />
      </div>
    );
  },
  video: (block, exporter) => {
    if (!block.props.url && !block.props.name) {
      // An un-uploaded media placeholder ("Add file") is an editing
      // affordance, not document content - it exports as nothing.
      return <></>;
    }
    // Video icon SVG
    const icon = (
      <svg
        height="18"
        width="18"
        viewBox="0 0 24 24"
        fill="#1976D2"
        style={{ display: "inline", verticalAlign: "middle" }}
      >
        <path d="M2 3.9934C2 3.44476 2.45531 3 2.9918 3H21.0082C21.556 3 22 3.44495 22 3.9934V20.0066C22 20.5552 21.5447 21 21.0082 21H2.9918C2.44405 21 2 20.5551 2 20.0066V3.9934ZM8 5V19H16V5H8ZM4 5V7H6V5H4ZM18 5V7H20V5H18ZM4 9V11H6V9H4ZM18 9V11H20V9H18ZM4 13V15H6V13H4ZM18 13V15H20V13H18ZM4 17V19H6V17H4ZM18 17V19H20V17H18Z" />
      </svg>
    );
    const previewWidth =
      "previewWidth" in block.props
        ? (block.props as any).previewWidth
        : undefined;
    return (
      <div style={{ margin: "8px 0" }}>
        <FileLink
          url={block.props.url}
          name={block.props.name}
          defaultText={exporter.dictionary.open_video_file}
          icon={icon}
        />
        <Caption
          caption={block.props.caption}
          width={previewWidth}
          textStyles={textStyles}
        />
      </div>
    );
  },
  file: (block, exporter) => {
    if (!block.props.url && !block.props.name) {
      // An un-uploaded media placeholder ("Add file") is an editing
      // affordance, not document content - it exports as nothing.
      return <></>;
    }
    // File icon SVG
    const icon = (
      <svg
        height="18"
        width="18"
        viewBox="0 0 24 24"
        fill="#888"
        style={{ display: "inline", verticalAlign: "middle" }}
      >
        <path d="M3 8L9.00319 2H19.9978C20.5513 2 21 2.45531 21 2.9918V21.0082C21 21.556 20.5551 22 20.0066 22H3.9934C3.44476 22 3 21.5501 3 20.9932V8ZM10 4V9H5V20H19V4H10Z" />
      </svg>
    );
    const previewWidth =
      "previewWidth" in block.props
        ? (block.props as any).previewWidth
        : undefined;
    return (
      <div style={{ margin: "8px 0" }}>
        <FileLink
          url={block.props.url}
          name={block.props.name}
          defaultText={exporter.dictionary.open_file}
          icon={icon}
        />
        <Caption
          caption={block.props.caption}
          width={previewWidth}
          textStyles={textStyles}
        />
      </div>
    );
  },
  image: (block) => {
    if (!block.props.url) {
      // An image without a URL is the editor's un-uploaded placeholder ("Add
      // image"), not document content - it exports as nothing. (The typst
      // exporter renders a labelled placeholder figure when a name is present;
      // this format has no placeholder rendering, so any url-less image is
      // omitted.)
      return <></>;
    }
    return (
      <Img
        src={block.props.url}
        width={block.props.previewWidth}
        alt={block.props.caption}
      />
    );
  },
  table: (block, t) => {
    // Render table using standard HTML table elements for email compatibility
    const table = block.content;
    if (!table || typeof table !== "object" || !Array.isArray(table.rows)) {
      return <Text {...textStyles.tableError}>Table data not available</Text>;
    }
    const headerRowsCount = table.headerRows ?? 0;
    const headerColsCount = table.headerCols ?? 0;

    return (
      <EmailTable>
        {table.rows.map((row, rowIndex) => (
          <tr key={rowIndex}>
            {row.cells.map((cell, colIndex) => {
              const normalizedCell = mapTableCell(cell);
              return (
                <EmailTableCell
                  key={colIndex}
                  cell={normalizedCell.props}
                  header={
                    rowIndex < headerRowsCount || colIndex < headerColsCount
                      ? "unscoped"
                      : undefined
                  }
                  colors={t.options.colors}
                  textStyles={textStyles}
                >
                  {t.transformInlineContent(normalizedCell.content)}
                </EmailTableCell>
              );
            })}
          </tr>
        ))}
      </EmailTable>
    );
  },
  blockTable: createBlockTableMapping(textStyles),
  quote: (block, t) => {
    // Render block quote with a left border and subtle background for email compatibility
    return (
      <Text
        {...textStyles.quote}
        style={{
          borderLeft: "2px solid #bdbdbd",
          padding: "0px 12px",
          fontStyle: "italic",
          color: t.options.colors.gray.text,
          display: "block",
          ...defaultReactEmailTextStyles.quote.style,
          ...textStyles.quote?.style,
        }}
      >
        {t.transformInlineContent(block.content)}
      </Text>
    );
  },
  pageBreak: () => {
    // In email, a page break can be represented as a horizontal rule
    return (
      <hr
        style={{
          border: "none",
          borderTop: "2px dashed #ccc",
          margin: "24px 0",
        }}
      />
    );
  },
  divider: () => {
    return (
      <hr
        style={{
          border: "none",
          borderTop: "1px solid #ccc",
          margin: "11.5px 0",
        }}
      />
    );
  },
  // Email clients handle side-by-side layout poorly, so columns are stacked:
  // these layout block mappings place their children (which the exporter passes
  // in) one after another, with no wrapper of their own - so the column
  // contents render flat, in document order.
  column: {
    withChildren: (
      _block,
      _exporter,
      _nestingLevel,
      _numberedListIndex,
      children,
    ) => <>{children}</>,
  },
  columnList: {
    withChildren: (
      _block,
      _exporter,
      _nestingLevel,
      _numberedListIndex,
      children,
    ) => <>{children}</>,
  },
});

const createBlockTableMapping =
  (
    textStyles: ReactEmailTextStyles = defaultReactEmailTextStyles,
  ): BlockMapping<
    { blockTable: typeof blockTable.config },
    any,
    any,
    React.ReactElement<any>,
    React.ReactElement<typeof Link> | React.ReactElement<HTMLSpanElement>
  >["blockTable"] =>
  async (block, exporter) => {
    if (!(exporter instanceof ReactEmailExporter)) {
      throw new Error(
        "The email block table mapping requires ReactEmailExporter",
      );
    }

    const {
      rows,
      headerRows = 0,
      headerCols = 0,
      columnWidths,
    } = block.content;
    // HTML lays out the spans. Track occupied columns to find each cell's
    // logical start for header scope, including rowspans from earlier rows.
    const occupiedUntilRow: number[] = [];
    const tableRows = [];
    for (const [rowIndex, row] of rows.entries()) {
      const cells = [];
      let column = 0;
      for (const cell of row.cells) {
        while ((occupiedUntilRow[column] ?? 0) > rowIndex) {
          column++;
        }
        const startColumn = column;
        const endColumn = startColumn + (cell.props.colspan ?? 1);
        for (; column < endColumn; column++) {
          occupiedUntilRow[column] = rowIndex + (cell.props.rowspan ?? 1);
        }
        cells.push(
          <EmailTableCell
            key={startColumn}
            cell={cell.props}
            header={
              rowIndex < headerRows
                ? "col"
                : startColumn < headerCols
                  ? "row"
                  : undefined
            }
            colors={exporter.options.colors}
            textStyles={textStyles}
          >
            {await exporter.transformBlocks(cell.content)}
          </EmailTableCell>,
        );
      }
      tableRows.push(<tr key={rowIndex}>{cells}</tr>);
    }
    return <EmailTable columnWidths={columnWidths}>{tableRows}</EmailTable>;
  };

export const reactEmailBlockMappingForDefaultSchema =
  createReactEmailBlockMappingForDefaultSchema();

// Helper for file-like blocks (audio, video, file)
function FileLink({
  url,
  name,
  defaultText,
  icon,
}: {
  url?: string;
  name?: string;
  defaultText: string;
  icon: React.ReactElement;
}) {
  return (
    <Link
      href={url}
      style={{
        textDecoration: "none",
        color: "#333",
        display: "inline-flex",
        alignItems: "center",
        gap: 8,
        fontSize: 16,
      }}
    >
      {icon}
      <span style={{ verticalAlign: "middle" }}>{name || defaultText}</span>
    </Link>
  );
}

function Caption({
  caption,
  width,
  textStyles,
}: {
  caption?: string;
  width?: number;
  textStyles: ReactEmailTextStyles;
}) {
  if (!caption) {
    return null;
  }
  return (
    <Text
      {...textStyles.caption}
      style={{
        width,
        fontSize: 13,
        color: "#888",
        margin: "4px 0 0 0",
        ...defaultReactEmailTextStyles.caption.style,
        ...textStyles.caption?.style,
      }}
    >
      {caption}
    </Text>
  );
}
