import type { Mark, Node } from "prosemirror-model";

import { areaOf, isSuggestion } from "./areas.js";

// The text of the changes of each area of the display, for a short text
// about a change, for example the header of the card of an area.

/**
 * The new text and the removed text of an area. Each one is in full words:
 * a change of a part of a word gives the full word.
 *
 * @internal
 */
export type AreaText = { inserted: string; removed: string };

/**
 * The text of the suggestions of each area, by the number of the area. A
 * block that is new or removed gives its full text; a change in the text
 * of a block gives its changed words. The texts of two changes have a
 * space between them. An area that changes only a format or a type has
 * no text.
 *
 * @internal
 */
export function textsOfAreas(doc: Node): Map<number, AreaText> {
  const texts = new Map<number, AreaText>();
  function add(area: number, kind: Kind, text: string) {
    const each = texts.get(area) ?? { inserted: "", removed: "" };
    texts.set(area, each);
    each[kind] += each[kind] === "" ? text : ` ${text}`;
  }
  doc.descendants((node) => {
    const mark = node.marks.find(isSuggestion);
    const kind = mark === undefined ? undefined : kindOf(mark);
    // A block that is new or removed, with its full content: the texts of
    // its blocks (child blocks, the cells of a table), with a space between
    // them.
    if (mark !== undefined && kind !== undefined && !node.isInline) {
      add(areaOf(mark), kind, node.textBetween(0, node.content.size, " "));
      return false;
    }
    if (node.isTextblock) {
      for (const each of ["inserted", "removed"] as const) {
        for (const change of changedWords(node, each)) {
          add(change.area, each, change.text);
        }
      }
      return false;
    }
    return true;
  });
  return texts;
}

/** A text that changed: the new text of an insertion, or the old text of a removal. */
type Kind = keyof AreaText;

/** The kind of a mark of an insertion or a removal; a change of a format or a type has none. */
function kindOf(mark: Mark): Kind | undefined {
  if (mark.type.name === "insertion") {
    return "inserted";
  }
  if (mark.type.name === "deletion") {
    return "removed";
  }
  return undefined;
}

/**
 * The changed words of one kind in the text of a block: in the text with
 * the new text and without the removed text for `inserted`, and in the old
 * text for `removed`. Each run of a change grows to the start and the end
 * of its words.
 */
function changedWords(block: Node, kind: Kind) {
  let text = "";
  const runs: { area: number; from: number; to: number }[] = [];
  block.forEach((child) => {
    const mark = child.marks.find(isSuggestion);
    const childKind = mark === undefined ? undefined : kindOf(mark);
    // The text of the other kind is not in this form of the text.
    if (childKind !== undefined && childKind !== kind) {
      return;
    }
    const from = text.length;
    // An inline node that is not text (for example a mention) is one place.
    text += child.isText ? (child.text ?? "") : " ";
    if (mark === undefined || childKind !== kind) {
      return;
    }
    const area = areaOf(mark);
    const last = runs.at(-1);
    if (last !== undefined && last.area === area && last.to === from) {
      last.to = text.length;
    } else {
      runs.push({ area, from, to: text.length });
    }
  });
  return runs.map(({ area, from, to }) => {
    // A run grows to the full words at its two ends. An end with a space is
    // at the boundary of a word already: it does not grow.
    let start = from;
    while (start > 0 && inWord(text, start) && inWord(text, start - 1)) {
      start -= 1;
    }
    let end = to;
    while (end < text.length && inWord(text, end - 1) && inWord(text, end)) {
      end += 1;
    }
    return { area, text: text.slice(start, end).trim() };
  });
}

/** True if the character at `index` of `text` is a part of a word: not a space. */
function inWord(text: string, index: number): boolean {
  return /\S/.test(text.charAt(index));
}
