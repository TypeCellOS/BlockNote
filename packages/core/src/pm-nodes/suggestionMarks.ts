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
 * The kind of change that a suggestion mark shows, for the look of core (the
 * suggestion rules of `Block.css`):
 * - `insert`, `delete`: inserted or deleted content.
 * - `modification`: changed formatting (a dotted underline).
 * - `attributes`: changed attributes of a node (a card around a block).
 */
export type SuggestionMarkKind =
  | "insert"
  | "delete"
  | "modification"
  | "attributes";

/**
 * The attributions of a change besides its authors, by name: for example
 * `{ source: "ai" }` for a change that an AI made for its author. A store of
 * Yjs keeps them on the change (see `mapAttributionToMark`). The values are
 * JSON values.
 */
export type CustomAttributions = Record<string, unknown>;

/**
 * The DOM of a suggestion mark, with the look of core (the suggestion rules
 * of `Block.css`). The Yjs attribution marks use it, and the suggestion marks
 * of an app can use it too.
 *
 * `dom` is the wrapper: `<ins>`, `<del>`, or a `<span>` (a `<div>` around a
 * block) for the other kinds. `contentDOM` is in it, with the classes of
 * core. The rules read the colors of the mark from the custom properties
 * `--user-color-light` and `--user-color-dark`: the caller sets them on `dom`,
 * or the CSS of an app sets them on `contentDOM`.
 *
 * The custom attributions go on `dom`, for the CSS of an app (see
 * `customAttributionDOMAttributes`).
 *
 * `className` replaces the classes of core: then only the CSS of the app
 * styles the content. `deletedLabel` is the label of a deleted block.
 */
export function createSuggestionMarkDOM(options: {
  kind: SuggestionMarkKind;
  inline: boolean;
  customAttributions?: CustomAttributions | null;
  className?: string;
  deletedLabel?: string;
}): { dom: HTMLElement; contentDOM: HTMLElement } {
  const { kind, inline } = options;
  const dom = document.createElement(wrapperTag(kind, inline));
  // The wrapper is always `display: contents`, so it never generates a box
  // of its own: an inline `<ins>`/`<del>` around block or table content
  // (e.g. a suggestion that spans table cells) would otherwise break the
  // layout. Because a `display: contents` element paints nothing, the rules
  // of core style the content span, which inherits the colors of the mark
  // from the wrapper.
  dom.style.display = "contents";
  if (kind === "modification" || kind === "attributes") {
    dom.dataset["type"] = kind;
  }
  for (const [name, value] of Object.entries(
    customAttributionDOMAttributes(options.customAttributions),
  )) {
    dom.setAttribute(name, value);
  }

  const deleted = kind === "delete";
  const contentDOM = document.createElement("span");
  if (inline) {
    // Inline content: the span is a real inline box that carries the
    // highlight (`.bn-suggestion-mark`) or the class of the app.
    contentDOM.className =
      options.className ?? coreClassName(deleted, "bn-suggestion-mark");
  } else {
    // A mark around a block wraps block or table structure (e.g.
    // `<tr>`/`<td>`/`<p>`). The span must be `display: contents`, so it does
    // not put an inline box into the layout of a table (the browser would
    // fix up the table with anonymous boxes and break it). Such a span has
    // no box to paint a background on, so the `.bn-suggestion-node` rule
    // styles its children (the wrapped nodes). A class of the app should
    // also style the children (e.g. `.my-class > *`).
    contentDOM.style.display = "contents";
    contentDOM.className =
      options.className ?? coreClassName(deleted, "bn-suggestion-node");
    if (deleted && options.deletedLabel !== undefined) {
      // A deleted block shows the "Deleted" label with a `::before` (see
      // `Block.css`). The label goes to the stylesheet as a CSS string in
      // `--deleted-label`, so the stylesheet does not depend on the
      // language. The wrapped node shows the label: it inherits the
      // property.
      contentDOM.style.setProperty(
        "--deleted-label",
        JSON.stringify(options.deletedLabel),
      );
    }
  }
  dom.appendChild(contentDOM);
  return { dom, contentDOM };
}

/**
 * The DOM attributes of the custom attributions of a change, for the CSS of
 * an app: `data-attribution-<name>` for each custom attribution whose name
 * has only letters, digits, `_` and `-`. A string value goes as it is, a
 * different value as JSON. The wrapper of a suggestion mark and the box of
 * its tooltip have them.
 */
export function customAttributionDOMAttributes(
  customAttributions: CustomAttributions | null | undefined,
): Record<`data-${string}`, string> {
  return Object.fromEntries(
    Object.entries(customAttributions ?? {})
      .filter(([name]) => CUSTOM_ATTRIBUTION_NAME.test(name))
      .map(([name, value]) => [
        `${CUSTOM_ATTRIBUTION_PREFIX}${name}`,
        typeof value === "string" ? value : JSON.stringify(value),
      ]),
  );
}

/**
 * The custom attributions of a suggestion mark, from the `data-attribution-*`
 * attributes of its wrapper (see `customAttributionDOMAttributes`), as
 * strings.
 */
export function customAttributionsOfElement(
  element: Element,
): Record<string, string> {
  return Object.fromEntries(
    [...element.attributes]
      .filter((attribute) =>
        attribute.name.startsWith(CUSTOM_ATTRIBUTION_PREFIX),
      )
      .map((attribute) => [
        attribute.name.slice(CUSTOM_ATTRIBUTION_PREFIX.length),
        attribute.value,
      ]),
  );
}

/** The prefix of the DOM attribute of a custom attribution. */
const CUSTOM_ATTRIBUTION_PREFIX = "data-attribution-";

/** A name of a custom attribution that can be part of a DOM attribute name. */
const CUSTOM_ATTRIBUTION_NAME = /^[\w-]+$/;

/** The element of the wrapper of a suggestion mark. */
function wrapperTag(kind: SuggestionMarkKind, inline: boolean): string {
  if (kind === "insert") {
    return "ins";
  }
  if (kind === "delete") {
    return "del";
  }
  return inline ? "span" : "div";
}

/** The classes of core for the content of a mark: `base`, and its `--delete` variant for a deletion. */
function coreClassName(deleted: boolean, base: string): string {
  return deleted ? `${base} ${base}--delete` : base;
}
