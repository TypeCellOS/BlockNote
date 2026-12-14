import {
  TypstCompiler,
  type CompilePdfResult,
  type TypstCompilerOptions,
  type TypstDiagnostic,
} from "@blocknote/xl-typst-compiler";
import { type FontSource, readFontBytes } from "./fontSource.js";

export interface TypstCompileOptions {
  /**
   * The compiler wasm module: a URL (string or `URL`) or the module bytes.
   * Omitted, it loads from `@blocknote/xl-typst-compiler`'s own package
   * files - bundlers emit it as an asset, so zero-config exports involve no
   * CDN. The module is loaded once per page; only the first compile's value
   * is used.
   */
  wasm?: TypstCompilerOptions["wasm"];
  /**
   * Font files to load into the compiler - the body fonts the
   * source references (e.g. Inter, Geist Mono). This low-level function
   * has no defaults (`PDFExporter` adds those); the compiler ships no
   * fonts of its own: text renders only with supplied fonts, and a
   * document needing a missing one fails to compile (loudly, not with
   * substituted glyphs).
   *
   * Fonts are selected by the family name embedded in each file's name
   * table (array order and file names play no role) - the exporter's
   * `fontFamily` options must match it exactly. A mismatch surfaces as an
   * `unknown font family` entry in the result's `compileWarnings`;
   * `TypstCompiler.fontFamilies` (from `@blocknote/xl-typst-compiler`)
   * lists what a font file actually declares. Supply TTF, OTF, or TTC
   * files. Unsupported or unreadable font data fails compilation.
   */
  fonts?: readonly FontSource[];
  /**
   * The emoji source: an emoji-capable font (or fonts) as bytes. Unlike
   * react-pdf's image-based `emojiSource`, Typst renders emoji from a font,
   * so this is how you supply one. Required for PDF/UA-1 conformant output
   * that contains emoji - the browser has no OS font access, so without it
   * emoji render as `.notdef` and fail ISO 14289-1 clauses 7.21.7 / 7.21.8.
   * Loaded alongside {@link fonts} (this is just a clearer, dedicated
   * channel for it).
   */
  emojiFont?: FontSource | FontSource[];
  /**
   * Image/asset files to map into the compiler's virtual filesystem, keyed
   * by the Typst path referenced in the source (e.g. `/assets/asset-0`).
   * Populate from `TypstExporter.assetFiles`.
   */
  assets?: ReadonlyMap<string, Uint8Array>;
  /**
   * PDF creation timestamp in seconds since the Unix epoch (UTC). Pass a
   * fixed value for byte-reproducible output; omitted means no timestamp.
   */
  creationTimestamp?: number;
}

function fontError(
  label: string,
  reason: string,
  hint?: string,
): TypstDiagnostic {
  return {
    message: `${label}: ${reason}`,
    hints: [hint ?? "Supply the original TTF, OTF, or TTC font file."],
  };
}

function getFontFormatError(
  bytes: Uint8Array,
  label: string,
): TypstDiagnostic | undefined {
  const webFontHint =
    "Unpack the webfont with decodeWebFont from @blocknote/xl-pdf-exporter/font before supplying it.";
  switch (String.fromCharCode(...bytes.subarray(0, 4))) {
    case "\0\x01\0\0":
    case "true":
    case "OTTO":
    case "ttcf":
      return undefined;
    case "wOFF":
      return fontError(label, "WOFF is not supported.", webFontHint);
    case "wOF2":
      return fontError(label, "WOFF2 is not supported.", webFontHint);
    default:
      return fontError(label, "Unrecognized font format.");
  }
}

/**
 * Compile Typst source to PDF with the wasm engine
 * (`@blocknote/xl-typst-compiler`). Compilation failure - invalid markup,
 * a missing font, or PDF-standard validation - is part of the contract and
 * comes back as a typed result, not an exception.
 *
 * Pass `pdfStandard: "ua-1"` for a *validated*, declared PDF/UA-1; without
 * it the output is tagged (accessible structure tree) but carries no
 * conformance claim.
 */
export async function compileTypstToPdf(
  typst: string,
  options: TypstCompileOptions & {
    pdfStandard?: string;
    tagged?: boolean;
  } = {},
): Promise<CompilePdfResult> {
  const emojiFonts = [options.emojiFont ?? []].flat();
  const sources = [
    ...(options.fonts ?? []).map((source, index) => ({
      source,
      label: `Body font ${index + 1}`,
    })),
    ...emojiFonts.map((source, index) => ({
      source,
      label: `Emoji font ${index + 1}`,
    })),
  ];
  const inputs = await Promise.all(
    sources.map(async ({ source, label }) => ({
      font: await readFontBytes(source),
      label,
    })),
  );
  const fonts: { bytes: Uint8Array; label: string }[] = [];
  const compileErrors: TypstDiagnostic[] = [];
  for (const { font, label } of inputs) {
    if (font.error !== undefined) {
      compileErrors.push(fontError(label, font.error));
      continue;
    }
    const problem = getFontFormatError(font.bytes, label);
    if (problem) {
      compileErrors.push(problem);
    } else {
      fonts.push({ bytes: font.bytes, label });
    }
  }
  if (compileErrors.length) {
    return { error: "compile-failed", compileErrors, compileWarnings: [] };
  }
  // A fresh instance per compile: the wasm module is loaded once globally
  // and Typst's caches are module-wide, so instance creation (including
  // parsing the fonts) costs single-digit milliseconds - not worth any
  // reuse scheme, and it keeps compiles fully independent.
  const compiler = await TypstCompiler.create({ wasm: options.wasm });
  const loaded: Uint8Array[] = [];
  for (const { bytes, label } of fonts) {
    if (compiler.addFont(bytes) > 0) {
      loaded.push(bytes);
    } else if (
      !loaded.some(
        (font) =>
          font.length === bytes.length &&
          font.every((byte, index) => byte === bytes[index]),
      )
    ) {
      // Typst returns zero for both rejected files and byte-identical repeats.
      compileErrors.push(fontError(label, "Typst could not load this font."));
    }
  }
  if (compileErrors.length) {
    return { error: "compile-failed", compileErrors, compileWarnings: [] };
  }
  return compiler.compilePdf(typst, {
    assets: options.assets,
    pdfStandard: options.pdfStandard,
    tagged: options.tagged,
    creationTimestamp: options.creationTimestamp,
  });
}
