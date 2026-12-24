import {
  Block,
  BlockNoteSchema,
  BlockSchema,
  COLORS_DEFAULT,
  Exporter,
  ExporterOptions,
  InlineContentSchema,
  StyleSchema,
  StyledText,
} from "@blocknote/core";
import { corsProxyResolveFileUrl } from "../corsProxy.js";
import { loadFileBuffer } from "../fontFile.js";
import { getImageDimensions } from "../imageDimensions.js";
import { BlobReader, BlobWriter, TextReader, ZipWriter } from "@zip.js/zip.js";
import { cloneElement, Fragment, isValidElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { type FontSource, readTrueTypeFace } from "./fontSource.js";
import stylesXml from "./template/styles.xml?raw";
import { keyODTNodes } from "./util/keyODTNodes.js";
import {
  odtBlockMappingForDefaultSchema,
  renderDefaultTable,
} from "./defaultSchema/blocks.js";

type ODTElementProps = Record<string, unknown> & { children?: ReactNode };

/** Static TrueType faces that may be embedded in the document. */
export type OdtFont = {
  name: string;
  regular: FontSource;
  bold?: FontSource;
  italic?: FontSource;
  boldItalic?: FontSource;
};

export type OdtExporterOptions = Partial<ExporterOptions> & {
  /** Body family in BlockNote's styles. Defaults to Inter 18pt. */
  fontFamily?: string;
  /** Code family in BlockNote's styles. Defaults to Geist Mono. */
  monoFontFamily?: string;
  /** Families to embed instead of the bundled set. Names must be unique. */
  fonts?: readonly OdtFont[];
};

type FontFace = {
  name: string;
  fileName: string;
  data: Blob;
  weight?: "normal" | "bold";
  style?: "normal" | "italic";
};

const defaultBodyFamily = "Inter 18pt";
const defaultMonoFamily = "Geist Mono";
const fontVariants = {
  regular: { weight: "normal", style: "normal" },
  bold: { weight: "bold", style: "normal" },
  italic: { weight: "normal", style: "italic" },
  boldItalic: { weight: "bold", style: "italic" },
} as const satisfies Record<
  keyof Omit<OdtFont, "name">,
  Pick<FontFace, "weight" | "style">
>;

function escapeFontName(name: string): string {
  return name
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export class ODTExporter<
  B extends BlockSchema,
  S extends StyleSchema,
  I extends InlineContentSchema,
> extends Exporter<
  B,
  I,
  S,
  React.ReactNode,
  React.ReactNode,
  Record<string, string>,
  React.ReactNode
> {
  // "Styles" to be added to the AutomaticStyles section of the ODT file
  // Keyed by the style name
  private automaticStyles: Map<string, React.ReactNode> = new Map();

  // "Pictures" to be added to the Pictures folder in the ODT file
  // Keyed by the original image URL
  private pictures = new Map<
    string,
    {
      file: Blob;
      fileName: string;
      height: number;
      width: number;
    }
  >();

  // Embedded object sub-documents (e.g. formulas), added as
  // "Object N/content.xml" entries in the ODT file.
  private objects: Array<{
    path: string;
    contentXml: string;
    mediaType: string;
  }> = [];

  private styleCounter = 0;
  private registeredStyleNames = new Map<string, string>();

  private readonly fontFamily: string;
  public readonly monoFontFamily: string;
  private readonly fonts: readonly OdtFont[] | undefined;

  constructor(
    schema: BlockNoteSchema<B, I, S>,
    mappings: Exporter<
      NoInfer<B>,
      NoInfer<I>,
      NoInfer<S>,
      React.ReactNode,
      React.ReactNode,
      Record<string, string>,
      React.ReactNode
    >["mappings"],
    options?: OdtExporterOptions,
  ) {
    const defaults = {
      colors: COLORS_DEFAULT,
      // Proxy cross-origin image fetches so any host works in the browser, not
      // only CORS-enabled ones (mirrors the pdf/docx exporters).
      resolveFileUrl: corsProxyResolveFileUrl,
    } satisfies Partial<ExporterOptions>;

    const { fontFamily, monoFontFamily, fonts, ...exporterOptions } =
      options ?? {};
    super(schema, mappings, {
      ...defaults,
      ...exporterOptions,
      colors: options?.colors ?? COLORS_DEFAULT,
    });
    this.fontFamily = fontFamily ?? defaultBodyFamily;
    this.monoFontFamily = monoFontFamily ?? defaultMonoFamily;
    this.fonts = fonts;
  }

  protected async loadFonts(): Promise<FontFace[]> {
    async function load(
      name: string,
      fileName: string,
      variant: keyof typeof fontVariants,
      module: Promise<{ default: string }>,
    ): Promise<FontFace> {
      const data = await loadFileBuffer(await module);
      return {
        name,
        fileName,
        data: new Blob(
          [data instanceof ArrayBuffer ? data : new Uint8Array(data)],
          {
            type: "font/ttf",
          },
        ),
        ...fontVariants[variant],
      };
    }

    return Promise.all([
      load(
        defaultBodyFamily,
        "Inter_18pt-Regular.ttf",
        "regular",
        import("../../../../shared/assets/fonts/inter/Inter_18pt-Regular.ttf"),
      ),
      load(
        defaultBodyFamily,
        "Inter_18pt-Bold.ttf",
        "bold",
        import("../../../../shared/assets/fonts/inter/Inter_18pt-Bold.ttf"),
      ),
      load(
        defaultBodyFamily,
        "Inter_18pt-Italic.ttf",
        "italic",
        import("../../../../shared/assets/fonts/inter/Inter_18pt-Italic.ttf"),
      ),
      load(
        defaultBodyFamily,
        "Inter_18pt-BoldItalic.ttf",
        "boldItalic",
        import("../../../../shared/assets/fonts/inter/Inter_18pt-BoldItalic.ttf"),
      ),
      load(
        defaultMonoFamily,
        "GeistMono-Regular.ttf",
        "regular",
        import("../../../../shared/assets/fonts/GeistMono-Regular.ttf"),
      ),
    ]);
  }

  public transformStyledText(styledText: StyledText<S>): React.ReactNode {
    const stylesArray = this.mapStyles(styledText.styles);
    const styles = Object.assign({}, ...stylesArray);

    // A hard line break (shift+enter) arrives as "\n" inside the text. ODF
    // collapses raw whitespace, so explicit <text:line-break/> elements are
    // emitted between the lines instead (same as the code block mapping).
    const text = styledText.text
      .split("\n")
      .flatMap((line, index) =>
        index === 0 ? [line] : [<text:line-break key={index} />, line],
      );

    if (Object.keys(styles).length === 0) {
      return text;
    }

    // Like `registerStyle`, identical style combinations are deduplicated -
    // every styled run (each bold word, say) would otherwise create its own
    // automatic style. The key is prefixed so the two key spaces can't
    // collide.
    const key = "T:" + JSON.stringify(styles);
    let styleName = this.registeredStyleNames.get(key);
    if (styleName === undefined) {
      styleName = `BN_T${++this.styleCounter}`;
      this.automaticStyles.set(
        styleName,
        <style:style style:name={styleName} style:family="text">
          <style:text-properties {...styles} />
        </style:style>,
      );
      this.registeredStyleNames.set(key, styleName);
    }

    return <text:span text:style-name={styleName}>{text}</text:span>;
  }

  public async transformBlocks(
    blocks: Block<B, I, S>[],
    nestingLevel = 0,
    cellWidth?: number,
  ): Promise<Awaited<React.ReactNode>[]> {
    const ret: Awaited<React.ReactNode>[] = [];
    let numberedListIndex = 0;

    for (const block of blocks) {
      if (block.type === "numberedListItem") {
        numberedListIndex++;
      } else {
        numberedListIndex = 0;
      }

      const placesChildren = this.placesChildren(block);
      // Mappings that place their children own the layout: table cells start a fresh
      // indentation context instead of inheriting literal <text:tab>s.
      const children = await this.transformBlocks(
        block.children,
        placesChildren ? 0 : nestingLevel + 1,
        cellWidth,
      );
      const content = block.content;
      if (
        cellWidth !== undefined &&
        content &&
        "type" in content &&
        (content.type === "tableContent" ||
          content.type === "blockTableContent") &&
        Object.is(
          this.mappings.blockMapping[block.type],
          odtBlockMappingForDefaultSchema[
            content.type === "tableContent" ? "table" : "blockTable"
          ],
        )
      ) {
        ret.push(await renderDefaultTable(block.id, content, this, cellWidth));
      } else {
        ret.push(
          await this.mapBlock(
            block,
            placesChildren ? 0 : nestingLevel,
            numberedListIndex,
            children,
          ),
        );
      }
      if (!placesChildren) {
        ret.push(...children);
      }
    }

    return ret;
  }

  /** @internal Apply cell defaults without crossing a nested table. */
  public styleCellContent(
    node: ReactNode,
    defaults: { alignment?: string; color?: string; bold: boolean },
  ): ReactNode {
    if (!defaults.alignment && !defaults.color && !defaults.bold) {
      return node;
    }
    if (Array.isArray(node)) {
      return node.map((child) => this.styleCellContent(child, defaults));
    }
    if (!isValidElement<ODTElementProps>(node) || node.type === "table:table") {
      return node;
    }
    if (node.type !== "text:p" && node.type !== "text:h") {
      return cloneElement(node, {
        children: this.styleCellContent(node.props.children, defaults),
      });
    }

    // Writer applies these properties from the paragraph's style, including
    // when the paragraph is inside a list. Keep explicit styles and run overrides.
    const styleName = node.props["text:style-name"];
    const parent = typeof styleName === "string" ? styleName : "Standard";
    const existing = this.automaticStyles.get(parent);
    const style =
      isValidElement<ODTElementProps>(existing) &&
      existing.type === "style:style" &&
      existing.props["style:family"] === "paragraph"
        ? existing.props
        : { "style:parent-style-name": parent };
    const children = Array.isArray(style.children)
      ? style.children
      : [style.children];
    const paragraph = children.find(
      (child) =>
        isValidElement<ODTElementProps>(child) &&
        child.type === "style:paragraph-properties",
    );
    const text = children.find(
      (child) =>
        isValidElement<ODTElementProps>(child) &&
        child.type === "style:text-properties",
    );
    const other = children.filter(
      (child) => child !== paragraph && child !== text,
    );
    const name = this.registerStyle((name) => (
      <style:style {...style} style:family="paragraph" style:name={name}>
        {other}
        <style:paragraph-properties
          fo:text-align={defaults.alignment}
          {...paragraph?.props}
        />
        <style:text-properties
          fo:color={parent === "Codeblock" ? undefined : defaults.color}
          fo:font-weight={defaults.bold ? "bold" : undefined}
          {...text?.props}
        />
      </style:style>
    ));
    return cloneElement(node, { "text:style-name": name });
  }

  public async toODTDocument(
    blocks: Block<B, I, S>[],
    options?: {
      header?: string | XMLDocument;
      footer?: string | XMLDocument;
    },
  ): Promise<Blob> {
    // Mappings register assets and styles on their exporter. Give each call
    // its own registries, including when exports overlap or a mapping throws.
    const scoped: this = Object.create(this);
    scoped.automaticStyles = new Map();
    scoped.pictures = new Map();
    scoped.objects = [];
    scoped.styleCounter = 0;
    scoped.registeredStyleNames = new Map();
    return scoped.renderDocument(blocks, options);
  }

  private async renderDocument(
    blocks: Block<B, I, S>[],
    options?: { header?: string | XMLDocument; footer?: string | XMLDocument },
  ): Promise<Blob> {
    const xmlOptionToString = (xmlDocument: string | XMLDocument) => {
      const xmlNamespacesRegEx =
        /<([a-zA-Z0-9:]+)\s+?(?:xml)ns(?::[a-zA-Z0-9]+)?=".*"(.*)>/g;
      let stringifiedDoc = "";

      if (typeof xmlDocument === "string") {
        stringifiedDoc = xmlDocument;
      } else {
        const serializer = new XMLSerializer();

        stringifiedDoc = serializer.serializeToString(xmlDocument);
      }

      // Detect and remove XML namespaces (already defined in the root element)
      return stringifiedDoc.replace(xmlNamespacesRegEx, "<$1$2>");
    };
    const customFonts = this.fonts ?? [];
    const names = new Set<string>();
    for (const { name } of customFonts) {
      if (names.has(name)) {
        throw new Error(
          `ODT: duplicate font family "${name}". Provide one entry per family.`,
        );
      }
      names.add(name);
    }
    const fonts = this.fonts === undefined ? await this.loadFonts() : [];
    for (const [index, font] of customFonts.entries()) {
      for (const variant of [
        "regular",
        "bold",
        "italic",
        "boldItalic",
      ] as const) {
        const data = font[variant];
        if (data) {
          const bytes = await readTrueTypeFace(data, font.name, variant);
          fonts.push({
            name: font.name,
            fileName: `blocknote-${index}-${variant}.ttf`,
            data: new Blob([new Uint8Array(bytes)], { type: "font/ttf" }),
            ...fontVariants[variant],
          });
        }
      }
    }
    const blockContent = keyODTNodes(await this.transformBlocks(blocks));
    const styles = Array.from(this.automaticStyles, ([name, style]) => (
      <Fragment key={name}>{style}</Fragment>
    ));
    const pictures = Array.from(this.pictures.values());
    const fontFamilies = new Map<string, FontFace[]>(
      [this.fontFamily, this.monoFontFamily].map((name) => [name, []]),
    );
    for (const font of fonts) {
      const faces = fontFamilies.get(font.name);
      if (faces) {
        faces.push(font);
      } else {
        fontFamilies.set(font.name, [font]);
      }
    }
    const fontDeclarations = Array.from(fontFamilies, ([name, faces]) => (
      <style:font-face key={name} style:name={name} svg:font-family={name}>
        {faces.length > 0 && (
          <svg:font-face-src>
            {faces.map((face) => (
              <svg:font-face-uri
                key={face.fileName}
                xlink:href={`Fonts/${face.fileName}`}
                xlink:type="simple"
                loext:font-style={face.style ?? "normal"}
                loext:font-weight={face.weight ?? "normal"}
              >
                <svg:font-face-format svg:string="truetype" />
              </svg:font-face-uri>
            ))}
          </svg:font-face-src>
        )}
      </style:font-face>
    ));
    const header = xmlOptionToString(options?.header || "");
    const footer = xmlOptionToString(options?.footer || "");

    const content = (
      <office:document-content
        xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
        xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"
        xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"
        xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0"
        xmlns:xlink="http://www.w3.org/1999/xlink"
        xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"
        xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"
        xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"
        xmlns:loext="urn:org:documentfoundation:names:experimental:office:xmlns:loext:1.0"
        office:version="1.3"
      >
        <office:font-face-decls>{fontDeclarations}</office:font-face-decls>
        <office:automatic-styles>{styles}</office:automatic-styles>
        {(header || footer) && (
          <office:master-styles>
            <style:master-page
              style:name="Standard"
              style:page-layout-name="Mpm1"
              draw:style-name="Mdp1"
            >
              {header && (
                <style:header
                  dangerouslySetInnerHTML={{
                    __html: header,
                  }}
                ></style:header>
              )}
              {footer && (
                <style:footer
                  dangerouslySetInnerHTML={{
                    __html: footer,
                  }}
                ></style:footer>
              )}
            </style:master-page>
          </office:master-styles>
        )}
        <office:body>
          <office:text>{blockContent}</office:text>
        </office:body>
      </office:document-content>
    );

    const manifestNode = (
      <manifest:manifest
        xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"
        manifest:version="1.3"
      >
        <manifest:file-entry
          manifest:media-type="application/vnd.oasis.opendocument.text"
          manifest:full-path="/"
        />
        <manifest:file-entry
          manifest:media-type="text/xml"
          manifest:full-path="content.xml"
        />
        <manifest:file-entry
          manifest:media-type="text/xml"
          manifest:full-path="styles.xml"
        />
        {pictures.map((picture) => {
          return (
            <manifest:file-entry
              key={picture.fileName}
              manifest:media-type={picture.file.type}
              manifest:full-path={`Pictures/${picture.fileName}`}
            />
          );
        })}
        {fonts.map((font) => {
          return (
            <manifest:file-entry
              key={font.fileName}
              manifest:media-type="application/x-font-ttf"
              manifest:full-path={`Fonts/${font.fileName}`}
            />
          );
        })}
        {this.objects.flatMap((object) => [
          <manifest:file-entry
            key={object.path}
            manifest:media-type={object.mediaType}
            manifest:full-path={object.path}
          />,
          <manifest:file-entry
            key={`${object.path}content.xml`}
            manifest:media-type="text/xml"
            manifest:full-path={`${object.path}content.xml`}
          />,
        ])}
      </manifest:manifest>
    );
    const zipWriter = new ZipWriter(
      new BlobWriter("application/vnd.oasis.opendocument.text"),
    );

    // Serialize writes to the shared stream, starting with the uncompressed mimetype.
    await zipWriter.add(
      "mimetype",
      new TextReader("application/vnd.oasis.opendocument.text"),
      {
        compressionMethod: 0,
        level: 0,
        dataDescriptor: false,
        extendedTimestamp: false,
      },
    );

    const contentXml = renderToString(content);
    const manifestXml = renderToString(manifestNode);
    const generatedNames = new Set(
      Array.from(fontFamilies.keys(), escapeFontName),
    );
    const resolvedStylesXml = stylesXml
      .replace(
        /<style:font-face style:name="([^"]+)"[^>]*\/>\s*/g,
        (declaration, name) => (generatedNames.has(name) ? "" : declaration),
      )
      .replace(
        /\b(style:font-name(?:-asian|-complex)?|fo:font-family)="(Inter 18pt|Geist Mono)"/g,
        (_match, attribute, family) => {
          const name =
            family === defaultBodyFamily
              ? this.fontFamily
              : this.monoFontFamily;
          return `${attribute}="${escapeFontName(name)}"`;
        },
      )
      .replace(
        "<office:font-face-decls>",
        (openingTag) => openingTag + renderToString(<>{fontDeclarations}</>),
      );

    await zipWriter.add("content.xml", new TextReader(contentXml));
    await zipWriter.add("styles.xml", new TextReader(resolvedStylesXml));
    await zipWriter.add("META-INF/manifest.xml", new TextReader(manifestXml));
    for (const font of fonts) {
      await zipWriter.add(`Fonts/${font.fileName}`, new BlobReader(font.data));
    }
    for (const picture of pictures) {
      await zipWriter.add(
        `Pictures/${picture.fileName}`,
        new BlobReader(picture.file),
      );
    }
    for (const object of this.objects) {
      await zipWriter.add(
        `${object.path}content.xml`,
        new TextReader(object.contentXml),
      );
    }

    return zipWriter.close();
  }

  public registerStyle(style: (name: string) => React.ReactNode): string {
    // Identical definitions are deduplicated: mappings register their styles
    // per block, and a document with many alike blocks would otherwise fill
    // the automatic styles with copies. The definition is keyed by its
    // rendered shape, with a placeholder where the generated name appears.
    const key = "S:" + JSON.stringify(style("BN_STYLE_NAME_PLACEHOLDER"));
    const existing = this.registeredStyleNames.get(key);
    if (existing !== undefined) {
      return existing;
    }
    const styleName = `BN_S${++this.styleCounter}`;
    this.automaticStyles.set(styleName, style(styleName));
    this.registeredStyleNames.set(key, styleName);
    return styleName;
  }

  /**
   * Registers an embedded object sub-document (e.g. a formula) and returns
   * its path, for referencing from a `draw:object`'s `xlink:href`:
   *
   * ```tsx
   * <draw:frame draw:style-name="..." text:anchor-type="as-char">
   *   <draw:object
   *     xlinkHref={path}
   *     xlinkType="simple"
   *     xlinkShow="embed"
   *     xlinkActuate="onLoad"
   *   />
   * </draw:frame>
   * ```
   */
  public registerObject(
    contentXml: string,
    mediaType = "application/vnd.oasis.opendocument.formula",
  ): string {
    const path = `Object ${this.objects.length + 1}/`;
    this.objects.push({ path, contentXml, mediaType });
    return path;
  }

  public async registerPicture(url: string): Promise<{
    path: string;
    mimeType: string;
    height: number;
    width: number;
  }> {
    const mimeTypeFileExtensionMap = {
      "image/apng": "apng",
      "image/avif": "avif",
      "image/bmp": "bmp",
      "image/gif": "gif",
      "image/vnd.microsoft.icon": "ico",
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/svg+xml": "svg",
      "image/tiff": "tiff",
      "image/webp": "webp",
    };
    if (this.pictures.has(url)) {
      const picture = this.pictures.get(url)!;

      return {
        path: `Pictures/${picture.fileName}`,
        mimeType: picture.file.type,
        height: picture.height,
        width: picture.width,
      };
    }

    const blob = await this.resolveFile(url);
    const fileExtension =
      mimeTypeFileExtensionMap[
        blob.type as keyof typeof mimeTypeFileExtensionMap
      ] || "png";
    const fileName = `picture-${this.pictures.size}.${fileExtension}`;
    const { width, height } = await getImageDimensions(blob);

    this.pictures.set(url, {
      file: blob,
      fileName: fileName,
      height,
      width,
    });

    return { path: `Pictures/${fileName}`, mimeType: blob.type, height, width };
  }
}
