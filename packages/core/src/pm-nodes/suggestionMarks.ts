import { Editor, getExtensionField } from "@tiptap/core";

/**
 * The mark schema group shared by every "suggestion" mark — both the Yjs
 * collaboration marks (`y-attributed-*`) and the AI marks (`insertion` /
 * `deletion` / `modification`). A mark opts into being allowed on block nodes by
 * declaring this group in its spec (`group: BLOCK_LEVEL_SUGGESTION_GROUP`).
 */
export const BLOCK_LEVEL_SUGGESTION_GROUP = "blockLevelSuggestion";

/**
 * Block node specs (blockContainer, blockGroup, doc, table cells, columns...)
 * allow the suggestion marks so that a whole block can be marked inserted /
 * deleted / modified in suggestion mode.
 *
 * These marks only exist when the extension that provides them is loaded; a node
 * spec that referenced them unconditionally would make ProseMirror throw
 * "Unknown mark type" while building the schema of an editor that doesn't have
 * them (e.g. a plain, non-collaborative, non-AI editor) — this applies to a mark
 * group with no members too.
 *
 * Use this as a node's `marks` field: it returns the {@link
 * BLOCK_LEVEL_SUGGESTION_GROUP} group name (which ProseMirror expands to every
 * mark in the group) when at least one such mark is registered on the editor, or
 * `""` otherwise. It's evaluated at schema-build time, where the tiptap editor's
 * fully-flattened extension list is available on `this.editor`.
 */
export function suggestionMarks(editor: Editor | undefined): string {
  if (!editor) {
    return "";
  }
  const hasAttributionMark = editor.options.extensions.some((extension) => {
    if (extension.type !== "mark") {
      return false;
    }
    const group = getExtensionField(extension, "group") as string | undefined;
    return (
      typeof group === "string" &&
      group.split(" ").includes(BLOCK_LEVEL_SUGGESTION_GROUP)
    );
  });
  return hasAttributionMark ? BLOCK_LEVEL_SUGGESTION_GROUP : "";
}

/**
 * The attributions of a change besides its authors, by name: for example
 * `{ source: "ai" }` for a change that an AI made for its author. A store of
 * Yjs keeps them on the change (see `mapAttributionToMark`). A value is a
 * string, as YHub stores it.
 */
export type CustomAttributions = Record<string, string>;

/**
 * The DOM attributes of the custom attributions of a change, only for the
 * CSS of an app: `data-attribution-<name>` for each custom attribution whose
 * name has only ASCII letters, digits, `_` and `-`. The wrapper of a
 * suggestion mark and the box of its tooltip have them. The attributes are
 * not a copy of the data: the browser makes their names lowercase, and other
 * names have none.
 */
export function customAttributionDOMAttributes(
  customAttributions: CustomAttributions,
): Record<`data-${string}`, string> {
  return Object.fromEntries(
    Object.entries(customAttributions)
      .filter(([name]) => CUSTOM_ATTRIBUTION_NAME.test(name))
      .map(([name, value]) => [`${CUSTOM_ATTRIBUTION_PREFIX}${name}`, value]),
  );
}

/** The prefix of the DOM attribute of a custom attribution. */
const CUSTOM_ATTRIBUTION_PREFIX = "data-attribution-";

/** A name of a custom attribution that can be part of a DOM attribute name. */
const CUSTOM_ATTRIBUTION_NAME = /^[\w-]+$/;
