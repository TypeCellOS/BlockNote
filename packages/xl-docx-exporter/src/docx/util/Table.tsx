import {
  type BlockNoDefaults,
  type BlockSchema,
  type BlockTableContent,
  Exporter,
  type ExporterOptions,
  InlineContentSchema,
  mapTableCell,
  type StyleSchema,
  type TableCellProps,
  TableContent,
  UnreachableCaseError,
} from "@blocknote/core";
import {
  Table as DocxTable,
  Paragraph,
  ParagraphChild,
  ShadingType,
  TableCell,
  TableRow,
  VerticalMergeType,
} from "docx";

const DEFAULT_COLUMN_WIDTH = 120;
const TWIPS_PER_PIXEL = 15;
// Horizontal padding of a rich cell is 10px on each side.
const HORIZONTAL_MARGIN = 10 * TWIPS_PER_PIXEL;

export const Table = (
  data: TableContent<InlineContentSchema>,
  t: Exporter<any, any, any, any, ParagraphChild, any, any>,
  availableWidth?: number,
) => {
  const explicitWidths = data.columnWidths?.length
    ? Array.from(data.columnWidths, columnWidthInTwips)
    : undefined;
  // If headerRows is 1, then the first row is a header row
  const headerRows = new Array(data.headerRows ?? 0).fill(true);
  // If headerCols is 1, then the first column is a header column
  const headerCols = new Array(data.headerCols ?? 0).fill(true);
  return new DocxTable({
    layout: "autofit",
    columnWidths:
      explicitWidths && fittedColumnWidths(explicitWidths, availableWidth),
    rows: data.rows.map((row, rowIndex) => {
      const isHeaderRow = headerRows[rowIndex];
      return new TableRow({
        tableHeader: isHeaderRow,
        children: row.cells.map((c, colIndex) => {
          const width = explicitWidths?.[colIndex];
          const cell = mapTableCell(c);
          const isHeaderColumn = headerCols[colIndex];

          return new TableCell({
            width: width
              ? {
                  // The type is twentieths of a point (dxa)
                  size: width,
                  type: "dxa",
                }
              : undefined,
            columnSpan: cell.props.colspan,
            rowSpan: cell.props.rowspan,
            shading:
              cell.props.backgroundColor === "default" ||
              !cell.props.backgroundColor
                ? undefined
                : {
                    type: ShadingType.SOLID,
                    color: (() => {
                      const color =
                        t.options.colors[cell.props.backgroundColor]
                          ?.background;
                      if (!color) {
                        return undefined;
                      }
                      return color.slice(1);
                    })(),
                  },
            children: [
              new Paragraph({
                children: t.transformInlineContent(cell.content),

                alignment:
                  !cell.props.textAlignment ||
                  cell.props.textAlignment === "left"
                    ? undefined
                    : cell.props.textAlignment === "center"
                      ? "center"
                      : cell.props.textAlignment === "right"
                        ? "right"
                        : cell.props.textAlignment === "justify"
                          ? "distribute"
                          : (() => {
                              throw new UnreachableCaseError(
                                cell.props.textAlignment,
                              );
                            })(),
                run: {
                  // TODO add support for table headers exporting, bolding seems to not be working at the moment
                  bold: isHeaderRow || isHeaderColumn,
                  // TODO table paragraph color seems to not be working at the moment
                  // Probably because the runs are setting their own color
                  color:
                    cell.props.textColor === "default" || !cell.props.textColor
                      ? undefined
                      : (() => {
                          const color =
                            t.options.colors[cell.props.textColor]?.text;
                          if (!color) {
                            return undefined;
                          }
                          return color.slice(1);
                        })(),
                },
              }),
            ],
          });
        }),
      });
    }),
  });
};

export type TableCellAppearance = Pick<
  TableCellProps,
  "textAlignment" | "textColor"
> & {
  header: boolean;
  width: number;
};

export async function renderBlockTable<
  B extends BlockSchema,
  I extends InlineContentSchema,
  S extends StyleSchema,
>(
  data: BlockTableContent<B, I, S>,
  colors: ExporterOptions["colors"],
  renderCell: (
    content: BlockNoDefaults<B, I, S>[],
    appearance: TableCellAppearance,
  ) => Promise<(Paragraph | DocxTable)[]>,
  availableWidth?: number,
) {
  const colCount = Math.max(
    data.columnWidths?.length ?? 0,
    ...data.rows.map((row) =>
      row.cells.reduce((count, cell) => count + (cell.props.colspan ?? 1), 0),
    ),
  );
  const columnWidths = fittedColumnWidths(
    Array.from(
      { length: colCount },
      // The editor serializes unset tracks within mixed-width spans as zero.
      (_, column) =>
        columnWidthInTwips(data.columnWidths?.[column]) || undefined,
    ),
    availableWidth,
  );
  const grid: TableCell[][] = data.rows.map(() => []);
  const headerRows = data.headerRows ?? 0;
  const headerCols = data.headerCols ?? 0;
  for (const [rowIndex, row] of data.rows.entries()) {
    let column = 0;
    for (const cell of row.cells) {
      while (grid[rowIndex][column]) {
        column += grid[rowIndex][column].options.columnSpan ?? 1;
      }

      const {
        colspan = 1,
        rowspan = 1,
        backgroundColor,
        textAlignment,
        textColor,
      } = cell.props;
      const width = columnWidths
        .slice(column, column + colspan)
        .reduce((sum, track) => sum + track, 0);
      const fill =
        backgroundColor === "default"
          ? undefined
          : colors[backgroundColor]?.background.slice(1);
      const options = {
        width: { size: width, type: "dxa" as const },
        columnSpan: cell.props.colspan,
        shading: fill ? { type: ShadingType.CLEAR, fill } : undefined,
      };
      grid[rowIndex][column] = new TableCell({
        ...options,
        verticalMerge: rowspan > 1 ? VerticalMergeType.RESTART : undefined,
        children: await renderCell(cell.content, {
          textAlignment,
          textColor,
          header: rowIndex < headerRows || column < headerCols,
          width: width - 2 * HORIZONTAL_MARGIN,
        }),
      });
      // docx's rowSpan expansion inserts into partially populated rows. Place
      // continuations ourselves so staggered spans keep their logical columns.
      for (
        let nextRow = rowIndex + 1;
        nextRow < rowIndex + rowspan;
        nextRow++
      ) {
        grid[nextRow][column] = new TableCell({
          ...options,
          verticalMerge: VerticalMergeType.CONTINUE,
          children: [],
        });
      }
      column += colspan;
    }
  }
  return new DocxTable({
    layout: "autofit",
    columnWidths,
    margins: {
      top: HORIZONTAL_MARGIN / 2,
      bottom: HORIZONTAL_MARGIN / 2,
      left: HORIZONTAL_MARGIN,
      right: HORIZONTAL_MARGIN,
    },
    rows: grid.map(
      (cells, row) =>
        new TableRow({
          tableHeader: row < headerRows || undefined,
          children: cells.filter(Boolean),
        }),
    ),
  });
}

function columnWidthInTwips(width: number | undefined) {
  if (width === undefined) {
    return undefined;
  }
  const twips = width * 0.75 * 20;
  return twips >= 0 && Number.isFinite(twips) ? twips : undefined;
}

function fittedColumnWidths(
  tracks: (number | undefined)[],
  availableWidth?: number,
) {
  const unsetCount = tracks.filter((width) => width === undefined).length;
  const preferred = DEFAULT_COLUMN_WIDTH * TWIPS_PER_PIXEL;
  if (availableWidth === undefined || !unsetCount) {
    return tracks.map((width) => width ?? preferred);
  }
  // Fit unset tracks within the containing cell where possible, keeping
  // explicit widths intact even when they exceed its available space.
  const explicit = tracks.reduce<number>((sum, width) => sum + (width ?? 0), 0);
  const fallback = Math.max(
    1,
    Math.min(preferred, Math.floor((availableWidth - explicit) / unsetCount)),
  );
  return tracks.map((width) => width ?? fallback);
}
