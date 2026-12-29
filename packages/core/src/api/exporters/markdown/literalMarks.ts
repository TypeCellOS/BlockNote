// The exporter marks places in its output with U+FDD0 to U+FDD3 (see `OPENS`).
// Unicode reserves these characters for internal use, but a document can still
// contain them. U+FDD4 followed by a stand-in (U+FDD5 to U+FDD9) represents each
// of them, and U+FDD4 itself, while the exporter works.
const ESCAPE = "\uFDD4";
const STAND_IN_OFFSET = 5;

/** Replace the exporter's marks in a document, so that they are not removed. */
export function encodeLiteralMarks(text: string): string {
  return text.replace(
    /[\uFDD0-\uFDD4]/g,
    (mark) =>
      ESCAPE + String.fromCharCode(mark.charCodeAt(0) + STAND_IN_OFFSET),
  );
}

/** Restore what `encodeLiteralMarks` replaced. */
export function decodeLiteralMarks(text: string): string {
  return text.replace(/\uFDD4([\uFDD5-\uFDD9])/g, (_, standIn: string) =>
    String.fromCharCode(standIn.charCodeAt(0) - STAND_IN_OFFSET),
  );
}
