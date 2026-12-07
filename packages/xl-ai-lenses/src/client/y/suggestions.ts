import type { BlockNoteEditor } from "@blocknote/core";
import { SuggestionsExtension } from "@blocknote/core/y";

/** The names of the suggestion marks of core. */
const suggestionMarks = new Set([
  "y-attributed-insert",
  "y-attributed-delete",
  "y-attributed-format",
]);

/**
 * The suggestion commands of core in the editor.
 *
 * @internal
 */
export function suggestionsOf(editor: BlockNoteEditor<any, any, any>) {
  const extension = editor.getExtension(SuggestionsExtension);
  if (extension === undefined) {
    throw new Error(
      "The editor has no suggestions extension: give it a collaboration with a suggestion document",
    );
  }
  return extension;
}

/**
 * The ranges of the areas that the editor shows: text with a suggestion
 * mark, with no unchanged text between, in the sequence of the document.
 *
 * @internal
 */
export function areasOf(
  editor: BlockNoteEditor<any, any, any>,
): { from: number; to: number }[] {
  const areas: { from: number; to: number }[] = [];
  editor.prosemirrorState.doc.descendants((node, pos) => {
    if (
      !node.isText ||
      !node.marks.some((mark) => suggestionMarks.has(mark.type.name))
    ) {
      return;
    }
    const last = areas.at(-1);
    if (last !== undefined && last.to === pos) {
      last.to = pos + node.nodeSize;
    } else {
      areas.push({ from: pos, to: pos + node.nodeSize });
    }
  });
  return areas;
}
