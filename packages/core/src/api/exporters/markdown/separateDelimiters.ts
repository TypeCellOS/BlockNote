// Mark where each `**`, `*` or `~~` opens and closes a style until the text
// around it is known. Unicode reserves these characters for internal use.
// `encodeLiteralMarks` replaces any that the document itself contains.
export const OPENS = "\uFDD0";
export const CLOSES = "\uFDD1";

// Renders as nothing, and ends in punctuation.
const SEPARATOR = "<!-- -->";

// The lookbehinds keep a long run without a mark, such as in a code span, from
// being scanned again from each of its characters.
const DELIMITER_RUN =
  /(?:\uFDD0\*+)+|(?:\uFDD0~+)+|(?<!\*)(?:\*+\uFDD1)+|(?<!~)(?:~+\uFDD1)+/g;

// Parsers disagree on whether symbols such as `€` are punctuation. Take the
// reading that adds a separator: only ASCII symbols count outside a style, but
// all symbols count inside it. A mark stands for the delimiter next to it.
const SEPARATE_OUTSIDE = /[\s\p{P}$+<=>^`|~\uFDD0\uFDD1]/u;
const PUNCTUATION_INSIDE = /[\p{P}\p{S}\p{Cs}\uFDD0\uFDD1]/u;

/**
 * Make each marked delimiter open or close its style, and remove the marks.
 *
 * GFM reads a delimiter between a letter and punctuation as literal text, as in
 * `a**[b](c)**`, and joins two that touch into one, as in `**a****b**`. An empty
 * comment between them prevents both.
 */
export function separateDelimiters(text: string): string {
  return text
    .replace(DELIMITER_RUN, (run, offset: number) => {
      const before = text[offset - 1] ?? "\n";
      const after = text[offset + run.length] ?? "\n";
      const opens = run.startsWith(OPENS);
      const [outside, inside] = opens ? [before, after] : [after, before];

      const isLiteral =
        !SEPARATE_OUTSIDE.test(outside) && PUNCTUATION_INSIDE.test(inside);
      const joinsPrevious =
        opens && before === CLOSES && text[offset - 2] === run[1];
      if (!isLiteral && !joinsPrevious) {
        return run;
      }
      return opens ? SEPARATOR + run : run + SEPARATOR;
    })
    .replace(/[\uFDD0\uFDD1]/g, "");
}
