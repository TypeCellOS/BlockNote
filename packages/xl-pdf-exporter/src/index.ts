// The Typst layer is re-exported so PDF consumers need only this package.
// The mappings passed to `PDFExporter` ARE Typst mappings - a custom block's
// single Typst mapping serves both the standalone `.typ` export
// (@blocknote/xl-typst-exporter) and the PDF export.
export * from "@blocknote/xl-typst-exporter";
export type { FontSource } from "./pdfua/fontSource.js";
export {
  PDFExporter,
  type PdfExporterOptions,
  type PdfExportOptions,
  type PdfExportResult,
  type PdfUAResult,
  type PdfUAViolation,
} from "./pdfExporter.js";
export {
  compileTypstToPdf,
  type TypstCompileOptions,
} from "./pdfua/compileTypst.js";
export {
  DEFAULT_EMOJI_FONT_FAMILY,
  loadDefaultBodyFonts,
  loadDefaultEmojiFont,
} from "./pdfua/defaultFonts.js";
export {
  isPdfStandardViolation,
  type CompilePdfResult,
  type TypstDiagnostic,
} from "@blocknote/xl-typst-compiler";
