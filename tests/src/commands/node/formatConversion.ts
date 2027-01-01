import {
  Block,
  BlockNoteSchema,
  BlockSchema,
  BlockTableContent,
  InlineContent,
  InlineContentSchema,
  isPartialLinkInlineContent,
  isStyledTextInlineContent,
  PartialBlock,
  PartialBlockTableContent,
  PartialInlineContent,
  PartialTableCell,
  StyledText,
  StyleSchema,
  TableCell,
  TableCellProps,
  TableContent,
} from "@blocknote/core";
import { UniqueID } from "@blocknote/core/extensions";

function textShorthandToStyledText(
  content: string | StyledText<any>[] = "",
): StyledText<any>[] {
  if (typeof content === "string") {
    return [
      {
        type: "text",
        text: content,
        styles: {},
      },
    ];
  }
  return content;
}

function partialContentToInlineContent(
  content:
    | PartialInlineContent<any, any>
    | PartialTableCell<any, any>
    | TableContent<any>
    | undefined,
  inlineContentSchema?: InlineContentSchema,
):
  | InlineContent<any, any>[]
  | TableContent<any>
  | TableCell<any, any>
  | undefined {
  if (typeof content === "string") {
    return textShorthandToStyledText(content);
  }

  if (Array.isArray(content)) {
    return content.flatMap((partialContent) => {
      if (typeof partialContent === "string") {
        return textShorthandToStyledText(partialContent);
      } else if (isPartialLinkInlineContent(partialContent)) {
        return {
          ...partialContent,
          content: textShorthandToStyledText(partialContent.content),
        };
      } else if (isStyledTextInlineContent(partialContent)) {
        return partialContent;
      } else {
        // custom inline content

        // Plain inline content (e.g. inline math) resolves to a bare string,
        // not a StyledText array - so keep the string as-is rather than
        // treating it as text shorthand.
        const config = inlineContentSchema?.[partialContent.type];
        const isPlain =
          typeof config === "object" && config.content === "plain";

        return {
          props: {},
          ...partialContent,
          content: isPlain
            ? (partialContent.content ?? "")
            : partialContentToInlineContent(
                partialContent.content,
                inlineContentSchema,
              ),
        } as any;
      }
    });
  } else if (content?.type === "tableContent") {
    return {
      type: "tableContent",
      columnWidths: content.columnWidths,
      headerRows: content.headerRows,
      headerCols: content.headerCols,
      rows: content.rows.map((row) => {
        const cells: any[] = row.cells.map((cell) => {
          if (!("type" in cell) || cell.type !== "tableCell") {
            return partialContentToInlineContent(
              {
                type: "tableCell",
                content: cell as any,
              },
              inlineContentSchema,
            );
          }
          return partialContentToInlineContent(cell, inlineContentSchema);
        });

        return {
          ...row,
          cells,
        };
      }),
    };
  } else if (content?.type === "tableCell") {
    return {
      type: "tableCell",
      content: partialContentToInlineContent(
        content.content,
        inlineContentSchema,
      ) as any[],
      props: tableCellProps(content.props),
    } satisfies TableCell<any, any>;
  }

  return content;
}

function tableCellProps(props?: Partial<TableCellProps>): TableCellProps {
  return {
    backgroundColor: props?.backgroundColor ?? "default",
    textColor: props?.textColor ?? "default",
    textAlignment: props?.textAlignment ?? "left",
    colspan: props?.colspan ?? 1,
    rowspan: props?.rowspan ?? 1,
  };
}

function normalizeBlockTable<
  B extends BlockSchema,
  I extends InlineContentSchema,
  S extends StyleSchema,
>(
  content: PartialBlockTableContent<B, I, S>,
  normalizeBlock: (block: PartialBlock<B, I, S>) => Block<B, I, S>,
): BlockTableContent<B, I, S> {
  return {
    ...content,
    columnWidths:
      content.columnWidths ??
      content.rows[0]?.cells.flatMap(({ props }) =>
        Array<undefined>(props?.colspan ?? 1).fill(undefined),
      ) ??
      [],
    rows: content.rows.map(({ cells }) => ({
      cells: cells.map((cell) => ({
        type: cell.type,
        props: tableCellProps(cell.props),
        content: (cell.content?.length
          ? cell.content
          : [{ id: undefined }]
        ).map((block) =>
          normalizeBlock({
            ...block,
            id: block.id ?? UniqueID.options.generateID(),
          }),
        ),
      })),
    })),
  };
}

export function partialBlocksToBlocksForTesting<
  BSchema extends BlockSchema,
  I extends InlineContentSchema,
  S extends StyleSchema,
>(
  schema: BlockNoteSchema<BSchema, I, S>,
  partialBlocks: Array<PartialBlock<BSchema, I, S>>,
): Array<Block<BSchema, I, S>> {
  return partialBlocks.map((partialBlock) =>
    partialBlockToBlockForTesting(
      schema.blockSchema,
      partialBlock,
      schema.inlineContentSchema,
    ),
  );
}

export function partialBlockToBlockForTesting<
  BSchema extends BlockSchema,
  I extends InlineContentSchema,
  S extends StyleSchema,
>(
  schema: BSchema,
  partialBlock: PartialBlock<BSchema, I, S>,
  inlineContentSchema?: InlineContentSchema,
): Block<BSchema, I, S> {
  const contentType: "inline" | "table" | "none" | "plain" =
    schema[partialBlock.type!].content;
  const isSimpleTable =
    contentType === "table" && partialBlock.type !== "blockTable";

  const withDefaults: Block<BSchema, I, S> = {
    id: "",
    type: partialBlock.type!,
    props: {} as any,
    content:
      contentType === "inline" || contentType === "plain"
        ? []
        : isSimpleTable
          ? {
              type: "tableContent",
              columnWidths: undefined,
              headerRows: undefined,
              headerCols: undefined,
              rows: [],
            }
          : (undefined as any),
    children: [] as any,
    ...partialBlock,
  };

  Object.entries(schema[partialBlock.type!].propSchema).forEach(
    ([propKey, propValue]) => {
      if (
        withDefaults.props[propKey] === undefined &&
        propValue.default !== undefined
      ) {
        (withDefaults.props as any)[propKey] = propValue.default;
      }
    },
  );

  if (contentType === "inline") {
    const content = withDefaults.content as InlineContent<I, S>[] | undefined;
    withDefaults.content = partialContentToInlineContent(
      content,
      inlineContentSchema,
    ) as any;
  } else if (isSimpleTable) {
    const content = withDefaults.content as TableContent<I, S> | undefined;
    withDefaults.content = {
      type: "tableContent",
      columnWidths:
        content?.columnWidths ||
        content?.rows[0]?.cells.map(() => undefined) ||
        [],
      headerRows: content?.headerRows || undefined,
      headerCols: content?.headerCols || undefined,
      rows:
        content?.rows.map((row) => ({
          cells: row.cells.map((cell) =>
            partialContentToInlineContent(cell, inlineContentSchema),
          ),
        })) || [],
    } as any;
  }

  const content = withDefaults.content;
  return {
    ...withDefaults,
    content:
      typeof content === "object" &&
      content !== null &&
      "type" in content &&
      content.type === "blockTableContent"
        ? normalizeBlockTable<BSchema, I, S>(content, (block) =>
            partialBlockToBlockForTesting(
              schema,
              { ...block, type: block.type ?? "paragraph" },
              inlineContentSchema,
            ),
          )
        : partialContentToInlineContent(content, inlineContentSchema),
    children: withDefaults.children.map((c) => {
      return partialBlockToBlockForTesting(schema, c, inlineContentSchema);
    }),
  } as any;
}

function addIdsToBlock(block: PartialBlock<any, any, any>) {
  if (!block.id) {
    block.id = UniqueID.options.generateID();
  }
  if (block.children) {
    addIdsToBlocks(block.children);
  }
}

export function addIdsToBlocks(blocks: PartialBlock<any, any, any>[]) {
  for (const block of blocks) {
    addIdsToBlock(block);
  }
}
