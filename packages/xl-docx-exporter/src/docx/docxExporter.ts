import {
  Block,
  BlockNoteSchema,
  BlockSchema,
  BlockTableContent,
  COLORS_DEFAULT,
  InlineContent,
  InlineContentSchema,
  StyleSchema,
  StyledText,
} from "@blocknote/core";
import {
  AlignmentType,
  CarriageReturn,
  Document,
  IRunPropertiesOptions,
  ISectionOptions,
  LevelFormat,
  Packer,
  Paragraph,
  ParagraphChild,
  Tab,
  Table,
  TextRun,
} from "docx";

import { Exporter, ExporterOptions } from "@blocknote/core";
import { corsProxyResolveFileUrl } from "../corsProxy.js";
import { loadFileBuffer } from "../fontFile.js";
import { docxBlockMappingForDefaultSchema } from "./defaultSchema/blocks.js";
import {
  type FontSource,
  readFontBytes,
  readTrueTypeFace,
} from "./fontSource.js";
import {
  clampListLevel,
  DOCX_LIST_LEVEL_COUNT,
  listReference,
} from "./listLevels.js";
import {
  DOCXBlock,
  DOCXBlockResult,
  docxContent,
  isTabIndentedParagraph,
} from "./mapping.js";
import {
  renderBlockTable,
  Table as renderSimpleTable,
  type TableCellAppearance,
} from "./util/Table.js";

// get constructor arg type from Document
type DocumentOptions = Partial<ConstructorParameters<typeof Document>[0]>;

/** Static TrueType faces that may be embedded in the document. */
export type DocxFont = {
  name: string;
  regular: FontSource;
  bold?: FontSource;
  italic?: FontSource;
  boldItalic?: FontSource;
};

export type DocxExporterOptions = Partial<ExporterOptions> & {
  /** Body family in BlockNote's styles. Defaults to Inter 18pt. */
  fontFamily?: string;
  /** Code family in BlockNote's styles. Defaults to Geist Mono. */
  monoFontFamily?: string;
  /** Families to embed instead of the bundled set. Names must be unique. */
  fonts?: readonly DocxFont[];
};

const defaultBodyFamily = "Inter 18pt";
const defaultMonoFamily = "Geist Mono";
type ListType = "bulletListItem" | "numberedListItem";
/** @internal */
export type ListDefinition = {
  type: ListType;
  levels: Map<number, ListType>;
  // The number each numbered level starts at, for levels that don't start at 1.
  starts: Map<number, number>;
};

const DEFAULT_TAB_STOP =
  /* default font size */ 16 *
  /* 1 pixel is 0.75 points */ 0.75 *
  /* 1.5em*/ 1.5 *
  /* 1 point is 20 twips */ 20;

/**
 * Exports a BlockNote document to a .docx file using the docxjs library.
 */
export class DOCXExporter<
  B extends BlockSchema,
  S extends StyleSchema,
  I extends InlineContentSchema,
> extends Exporter<
  B,
  I,
  S,
  DOCXBlockResult,
  ParagraphChild,
  IRunPropertiesOptions,
  TextRun
> {
  private readonly fontFamily: string;
  private readonly monoFontFamily: string;
  private readonly fonts: readonly DocxFont[] | undefined;

  public constructor(
    /**
     * The schema of your editor. The mappings are automatically typed checked against this schema.
     */
    schema: BlockNoteSchema<B, I, S>,
    /**
     * The mappings that map the BlockNote schema to the docxjs content.
     * Pass {@link docxDefaultSchemaMappings} for the default schema.
     */
    protected readonly mappings: Exporter<
      NoInfer<B>,
      NoInfer<I>,
      NoInfer<S>,
      DOCXBlockResult,
      ParagraphChild,
      IRunPropertiesOptions,
      TextRun
    >["mappings"],
    options?: DocxExporterOptions,
  ) {
    const defaults = {
      colors: COLORS_DEFAULT,
      resolveFileUrl: corsProxyResolveFileUrl,
    } satisfies Partial<ExporterOptions>;

    const { fontFamily, monoFontFamily, fonts, ...exporterOptions } =
      options ?? {};
    super(schema, mappings, { ...defaults, ...exporterOptions });
    this.fontFamily = fontFamily ?? defaultBodyFamily;
    this.monoFontFamily = monoFontFamily ?? defaultMonoFamily;
    this.fonts = fonts;
  }

  public transformStyledText(styledText: StyledText<S>, hyperlink?: boolean) {
    const stylesArray = this.mapStyles(styledText.styles);

    const styles: IRunPropertiesOptions = Object.assign(
      {} as IRunPropertiesOptions,
      ...stylesArray,
    );

    // A hard line break (shift+enter) arrives as "\n" inside the text. A raw
    // LF inside <w:t> is ignored by Word, so the lines are emitted with
    // explicit break elements (<w:cr/>) between them instead.
    const lines = styledText.text.split("\n");
    return new TextRun({
      ...styles,
      style: hyperlink ? "Hyperlink" : styles.style,
      ...(lines.length === 1
        ? { text: styledText.text }
        : {
            children: lines.flatMap((line, index) =>
              index === 0 ? [line] : [new CarriageReturn(), line],
            ),
          }),
    });
  }

  /**
   * Mostly for internal use, you probably want to use `toBlob` or `toDocxJsDocument` instead.
   * Collects numbering definitions for this transformation only. Overrides must
   * forward the collector so document options include the discovered levels.
   */
  public async transformBlocks(
    blocks: Block<B, I, S>[],
    nestingLevel = 0,
    // Internal collector supplied by toDocxJsDocument for this export only.
    listDefinitions = new Map<number, ListDefinition>(),
  ): Promise<Array<Paragraph | Table>> {
    return docxContent(
      await this.transformBlockResults(blocks, nestingLevel, listDefinitions),
      "document",
    );
  }

  /** @internal Used by the stock DOCX block table mapping. */
  public transformBlockTable(
    content: BlockTableContent<B, I, S>,
    listDefinitions?: Map<number, ListDefinition>,
    availableWidth?: number,
    parent?: TableCellAppearance,
  ) {
    return renderBlockTable(
      content,
      this.options.colors,
      async (blocks, cell) =>
        docxContent(
          await this.transformBlockResults(
            blocks,
            0,
            listDefinitions,
            undefined,
            parent
              ? {
                  ...cell,
                  header: cell.header || parent.header,
                  textColor:
                    cell.textColor === "default"
                      ? parent.textColor
                      : cell.textColor,
                }
              : cell,
          ),
          "table cell",
        ),
      availableWidth,
    );
  }

  /**
   * Transforms sibling runs, sharing a built-in parent's numbering instance only
   * when the child level has a compatible marker. Gaps, type switches, custom
   * mappings, and clamped depths keep independent instances to preserve restarts.
   */
  private async transformBlockResults(
    blocks: Block<B, I, S>[],
    nestingLevel: number,
    listDefinitions: Map<number, ListDefinition> | undefined,
    parentInstance?: number,
    cell?: TableCellAppearance,
  ): Promise<DOCXBlock[]> {
    const ret: DOCXBlock[] = [];

    // A run of sibling items continues its parent numbering at the next level.
    // OOXML fixes the marker type per level, so incompatible runs must instead
    // get their own definition. Breaks/type switches also need a fresh instance
    // to restart their counters without restarting the parent (#2225/#2227).
    let runListType: ListType | undefined;
    let runInstance = 0;
    const defaultBlockMappings: Partial<Record<string, unknown>> =
      docxBlockMappingForDefaultSchema;

    for (const b of blocks) {
      let numberingInstance = 0;
      let sharesNumbering = false;
      // Without a collector, use the standard numbering definitions.
      if (
        listDefinitions &&
        (b.type === "bulletListItem" || b.type === "numberedListItem")
      ) {
        // Generic block schemas do not narrow b.type to the literal union.
        const type: ListType =
          b.type === "bulletListItem" ? "bulletListItem" : "numberedListItem";
        // Only the built-in mappings guarantee use of listReference(instance).
        // Custom mappings can emit plain paragraphs or legacy references; an
        // equal instance argument alone does not make their counters restart.
        const mapping = this.mappings.blockMapping[type];
        sharesNumbering =
          Object.is(mapping, docxBlockMappingForDefaultSchema.bulletListItem) ||
          Object.is(mapping, docxBlockMappingForDefaultSchema.numberedListItem);
        if (type !== runListType) {
          const level = clampListLevel(nestingLevel);
          // Like in the editor, the first item of a numbered list sets the
          // number it starts at, and a start of 0 counts as 1.
          const start =
            type === "numberedListItem"
              ? (b.props as { start?: number }).start || 1
              : 1;
          const parent =
            parentInstance === undefined
              ? undefined
              : listDefinitions.get(parentInstance);
          const parentType = parent?.levels.get(level);
          if (
            parentInstance !== undefined &&
            sharesNumbering &&
            parent &&
            nestingLevel < DOCX_LIST_LEVEL_COUNT &&
            (parentType === undefined ||
              // A level has one start number, so a run that starts at another
              // number needs its own definition.
              (parentType === type &&
                (parent.starts.get(level) ?? 1) === start))
          ) {
            runInstance = parentInstance;
            parent.levels.set(level, type);
            if (start !== 1) {
              parent.starts.set(level, start);
            }
          } else {
            // Entries are never removed during an export, so the size gives
            // each independent list a fresh instance without shared state.
            runInstance = listDefinitions.size + 1;
            listDefinitions.set(runInstance, {
              type,
              levels: new Map([[level, type]]),
              starts: new Map(start === 1 ? [] : [[level, start]]),
            });
          }
          parentInstance = undefined;
          runListType = type;
        }
        numberingInstance = runInstance;
      } else {
        runListType = undefined;
        parentInstance = undefined;
      }

      const children = await this.transformBlockResults(
        b.children,
        nestingLevel + 1,
        listDefinitions,
        sharesNumbering ? numberingInstance : undefined,
        cell,
      );

      const placesChildren = this.placesChildren(b);
      if (!placesChildren) {
        for (const child of children) {
          // NOTE: nested tables not supported (we can't insert the new Tab before a table)
          if (isTabIndentedParagraph(child)) {
            child.addRunToFront(
              new TextRun({
                children: [new Tab()],
              }),
            );
          }
        }
      }

      // The `numberedListIndex` slot carries the numbering instance for the docx
      // block mappings (bullet/numbered list items); other block types ignore it.
      const mapping = this.mappings.blockMapping[b.type];
      const content = b.content;
      let self: DOCXBlockResult;
      if (
        content &&
        !Array.isArray(content) &&
        content.type === "blockTableContent"
      ) {
        // A mapping may delegate with a copy of the content. Bind the render
        // context to its exporter for this invocation, not to the input object.
        const scoped: this = Object.create(this);
        scoped.transformBlockTable = (
          data,
          definitions = listDefinitions,
          width = cell?.width,
        ) => this.transformBlockTable(data, definitions, width, cell);
        self = await scoped.mapBlock(
          b,
          nestingLevel,
          numberingInstance,
          children,
        );
      } else if (
        cell &&
        Object.is(mapping, docxBlockMappingForDefaultSchema.table) &&
        content &&
        "type" in content &&
        content.type === "tableContent"
      ) {
        self = renderSimpleTable(
          content,
          this,
          cell.width,
          (inline, color, header) =>
            this.withRunDefaults(
              inline,
              color === "default" ? cell.textColor : color,
              header || cell.header,
            ),
        );
      } else {
        self = await this.mapBlock(
          cell && Object.is(mapping, defaultBlockMappings[b.type])
            ? this.withCellAppearance(b, cell)
            : b,
          nestingLevel,
          numberingInstance,
          children,
        );
      }
      const mapped = Array.isArray(self) ? self : [self];
      ret.push(...mapped);
      // A layout block's mapping is handed its children and places them itself,
      // so they must not be appended after it as well.
      if (!placesChildren) {
        ret.push(...children);
      }
    }
    return ret;
  }

  private withCellAppearance(
    block: Block<B, I, S>,
    cell: TableCellAppearance,
  ): Block<B, I, S> {
    if (
      this.schema.blockSchema[block.type]?.content !== "inline" ||
      !Array.isArray(block.content)
    ) {
      return block;
    }

    // Word has no cell-level alignment or foreground. Give regular block
    // mappings inherited defaults while preserving explicit block and run styles.
    const textColor =
      typeof block.props.textColor === "string" &&
      block.props.textColor !== "default"
        ? block.props.textColor
        : cell.textColor;
    return {
      ...block,
      content: this.withRunDefaults(block.content, textColor, cell.header),
      props:
        block.props.textAlignment === "left" && cell.textAlignment
          ? { ...block.props, textAlignment: cell.textAlignment }
          : block.props,
    };
  }

  private withRunDefaults(
    content: InlineContent<InlineContentSchema, StyleSchema>[],
    textColor: string,
    header: boolean,
  ) {
    const inheritedStyles = {
      ...(header && this.schema.styleSchema.bold?.propSchema === "boolean"
        ? { bold: true }
        : {}),
      ...(textColor !== "default" &&
      this.schema.styleSchema.textColor?.propSchema === "string"
        ? { textColor }
        : {}),
    };
    function styleText<T extends StyleSchema>(
      text: StyledText<T>,
    ): StyledText<T> {
      const styles = { ...text.styles };
      if (styles.textColor === "default") {
        delete styles.textColor;
      }
      return { ...text, styles: { ...inheritedStyles, ...styles } };
    }
    return content.map((inline) => {
      if (inline.type === "text" && "styles" in inline) {
        return styleText(inline);
      }
      if (inline.type === "link" && "href" in inline) {
        return { ...inline, content: inline.content.map(styleText) };
      }
      return inline;
    });
  }

  protected async getFonts(): Promise<DocumentOptions["fonts"]> {
    // `docx` requires each font's `data` to be a Node `Buffer`. We derive the
    // type from docx because the browser Buffer polyfill has separate typings.
    type FontData = NonNullable<DocumentOptions["fonts"]>[number]["data"];
    async function toFontData(font: FontSource): Promise<FontData> {
      const bytes = await readFontBytes(font);
      const buffer =
        globalThis.Buffer ?? (await import("buffer/index.js")).Buffer;
      return buffer.from(bytes) as unknown as FontData;
    }
    async function customFace(
      font: DocxFont,
      face: keyof Omit<DocxFont, "name">,
      source: FontSource,
    ): Promise<FontData> {
      return toFontData(await readTrueTypeFace(source, font.name, face));
    }
    async function load(module: Promise<{ default: string }>) {
      return toFontData(await loadFileBuffer(await module));
    }

    if (this.fonts !== undefined) {
      const names = new Set<string>();
      for (const { name } of this.fonts) {
        if (names.has(name)) {
          throw new Error(
            `DOCX: duplicate font family "${name}". Provide one entry per family.`,
          );
        }
        names.add(name);
      }
      return Promise.all(
        this.fonts.map(async (font) => {
          const [data, bold, italic, boldItalic] = await Promise.all([
            customFace(font, "regular", font.regular),
            font.bold && customFace(font, "bold", font.bold),
            font.italic && customFace(font, "italic", font.italic),
            font.boldItalic && customFace(font, "boldItalic", font.boldItalic),
          ]);
          return { name: font.name, data, bold, italic, boldItalic };
        }),
      );
    }

    const [data, bold, italic, boldItalic, mono] = await Promise.all([
      load(
        import("../../../../shared/assets/fonts/inter/Inter_18pt-Regular.ttf"),
      ),
      load(import("../../../../shared/assets/fonts/inter/Inter_18pt-Bold.ttf")),
      load(
        import("../../../../shared/assets/fonts/inter/Inter_18pt-Italic.ttf"),
      ),
      load(
        import("../../../../shared/assets/fonts/inter/Inter_18pt-BoldItalic.ttf"),
      ),
      load(import("../../../../shared/assets/fonts/GeistMono-Regular.ttf")),
    ]);
    return [
      { name: defaultBodyFamily, data, bold, italic, boldItalic },
      { name: defaultMonoFamily, data: mono },
    ];
  }

  /**
   * Builds styles and numbering from the completed transformation's collector.
   * Overrides must forward that collector; legacy list references remain
   * available for custom mappings alongside the generated mixed-list references.
   */
  protected async createDefaultDocumentOptions(
    locale?: string,
    listDefinitions = new Map<number, ListDefinition>(),
    includeFonts = true,
  ): Promise<DocumentOptions> {
    let externalStyles = (await import("./template/word/styles.xml?raw"))
      .default;

    // Change only the font slots in the bundled styles. Caller-supplied XML
    // still takes precedence when the document options are merged.
    externalStyles = externalStyles.replace(
      /\b(w:ascii|w:cs|w:eastAsia|w:hAnsi)="(Inter|GeistMono)"/g,
      (_match, attribute, family) => {
        const name = family === "Inter" ? this.fontFamily : this.monoFontFamily;
        const escaped = name
          .replaceAll("&", "&amp;")
          .replaceAll('"', "&quot;")
          .replaceAll("<", "&lt;")
          .replaceAll(">", "&gt;");
        return `${attribute}="${escaped}"`;
      },
    );

    // Replace the language in styles.xml with the provided locale, or remove
    // the w:lang element entirely if no locale is provided (per ECMA-376
    // §17.3.2.20: omitting w:lang lets the application auto-detect language).
    const trimmedLocale = locale?.trim();
    if (trimmedLocale) {
      externalStyles = externalStyles.replace(
        /(<w:lang\b[^>]*\bw:val=")([^"]+)("[^>]*\/>)/g,
        (_match, prefix, _oldVal, suffix) =>
          `${prefix}${trimmedLocale}${suffix}`,
      );
    } else {
      externalStyles = externalStyles.replace(/\s*<w:lang\b[^>]*\/>/g, "");
    }

    // Cycle bullet symbols by depth (filled disc, hollow circle, filled
    // square), the same convention Word/LibreOffice/Google Docs use, so nested
    // bullet levels are visually distinct instead of all rendering as "•"
    // (#2226). These Unicode glyphs render in the document font, so they don't
    // depend on Symbol/Wingdings being installed.
    const bullets = ["•", "○", "▪"];
    /** Builds all supported levels, using the run's type for unused levels. */
    function listLevels(
      type: ListType,
      levels = new Map<number, ListType>(),
      starts = new Map<number, number>(),
    ) {
      return Array.from({ length: DOCX_LIST_LEVEL_COUNT }, (_, i) => {
        const bullet = (levels.get(i) ?? type) === "bulletListItem";
        return {
          start: starts.get(i) ?? 1,
          level: i,
          format: bullet ? LevelFormat.BULLET : LevelFormat.DECIMAL,
          text: bullet ? bullets[i % bullets.length] : `%${i + 1}.`,
          alignment: AlignmentType.LEFT,
          style: {
            paragraph: {
              indent: {
                left: DEFAULT_TAB_STOP * (i + 1),
                hanging: DEFAULT_TAB_STOP,
              },
            },
          },
        };
      });
    }
    return {
      numbering: {
        config: [
          {
            reference: "blocknote-numbered-list",
            levels: listLevels("numberedListItem"),
          },
          {
            reference: "blocknote-bullet-list",
            levels: listLevels("bulletListItem"),
          },
          ...Array.from(listDefinitions, ([instance, definition]) => ({
            reference: listReference(instance),
            levels: listLevels(
              definition.type,
              definition.levels,
              definition.starts,
            ),
          })),
        ],
      },
      fonts: includeFonts ? await this.getFonts() : undefined,
      defaultTabStop: 200,
      externalStyles,
    };
  }

  /**
   * Converts blocks to a .docx Blob with optional locale support.
   */
  public async toBlob(
    blocks: Block<B, I, S>[],
    options: {
      sectionOptions: Omit<ISectionOptions, "children">;
      documentOptions: DocumentOptions;
      /**
       * The document locale in OOXML format (e.g. en-US, fr-FR, de-DE).
       * If omitted, no language is set and the consuming application will use its own default.
       */
      locale?: string;
    } = {
      sectionOptions: {},
      documentOptions: {},
    },
  ) {
    const doc = await this.toDocxJsDocument(blocks, options);
    const globals: { Buffer?: typeof Buffer } = globalThis;
    if (globals.Buffer) {
      return Packer.toBlob(doc);
    }
    const { Buffer: buffer } = await import("buffer/index.js");
    const prevBuffer = globals.Buffer;
    try {
      // docxjs also accesses Buffer as a global.
      globals.Buffer ??= buffer as unknown as typeof Buffer;
      return Packer.toBlob(doc);
    } finally {
      globals.Buffer = prevBuffer;
    }
  }

  /**
   * Converts blocks to a docxjs Document with optional locale support.
   */
  public async toDocxJsDocument(
    blocks: Block<B, I, S>[],
    options: {
      sectionOptions: Omit<ISectionOptions, "children">;
      documentOptions: DocumentOptions;
      /**
       * The document locale in OOXML format (e.g. en-US, fr-FR, de-DE).
       * If omitted, no language is set and the consuming application will use its own default.
       */
      locale?: string;
    } = {
      sectionOptions: {},
      documentOptions: {},
    },
  ) {
    // Discover each list's level formats before building the numbering config.
    // Keep this state local: the same exporter can build documents concurrently.
    const listDefinitions = new Map<number, ListDefinition>();
    const children = await this.transformBlocks(blocks, 0, listDefinitions);
    const doc = new Document({
      ...(await this.createDefaultDocumentOptions(
        options.locale,
        listDefinitions,
        !Object.hasOwn(options.documentOptions, "fonts"),
      )),
      ...options.documentOptions,
      sections: [
        {
          children,
          ...options.sectionOptions,
        },
      ],
    });

    return doc;
  }
}
