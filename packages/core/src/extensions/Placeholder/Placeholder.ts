import type { Node } from "prosemirror-model";
import { Plugin, PluginKey } from "prosemirror-state";
import { Mapping, StepMap } from "prosemirror-transform";
import { Decoration, DecorationSet } from "prosemirror-view";

import {
  createExtension,
  type ExtensionOptions,
} from "../../editor/BlockNoteExtension.js";
import type { Dictionary } from "../../i18n/dictionary.js";

const PLUGIN_KEY = new PluginKey<DecorationSet>(`blocknote-placeholder`);

function placeholderAttrs(text: string | undefined) {
  if (text === undefined) {
    return;
  }
  return {
    class: "bn-has-placeholder",
    // Escape semicolons too so ProseMirror's style cleanup never treats
    // placeholder text as a separate declaration.
    style: `--bn-placeholder: "${text.replace(/["\\;\p{Cc}]/gu, (char) => `\\${char.charCodeAt(0).toString(16)} `)}"`,
  };
}

export const PlaceholderExtension = createExtension(
  ({
    editor,
    options,
  }: ExtensionOptions<{ placeholders?: Dictionary["placeholders"] }>) => {
    const {
      default: defaultText,
      emptyDocument,
      ...types
    } = options.placeholders ?? {};
    const byType = new Map(
      Object.entries(types).map(([type, text]) => [
        type,
        placeholderAttrs(text),
      ]),
    );
    const fallback = placeholderAttrs(defaultText);
    const emptyDocumentAttrs = placeholderAttrs(emptyDocument) ?? fallback;

    // A cursor widget can leave a trailing break after real text. Use the
    // document for emptiness and cache only placeholders shown off-cursor.
    function updatePlaceholders(
      doc: Node,
      decorations: DecorationSet,
      from: number,
      to: number,
    ) {
      // find() includes both endpoints. Pad nodesBetween to visit the same
      // blocks on either side of splits, joins, and zero-width deletions.
      const removed = decorations.find(from, to);
      const start = Math.max(0, from - 1);
      const end = Math.min(doc.content.size, to + 1);
      const added: Decoration[] = [];
      doc.nodesBetween(start, end, (node, pos) => {
        if (!node.isTextblock) {
          return;
        }
        if (node.content.size === 0) {
          const attrs = byType.get(node.type.name);
          if (attrs) {
            added.push(Decoration.node(pos, pos + node.nodeSize, attrs));
          }
        }
        return false;
      });
      return decorations.remove(removed).add(doc, added);
    }

    return {
      key: "placeholder",
      prosemirrorPlugins: [
        new Plugin({
          key: PLUGIN_KEY,
          state: {
            init: (_, { doc }) =>
              updatePlaceholders(doc, DecorationSet.empty, 0, doc.content.size),
            apply: (tr, decorations) => {
              // Mark and attribute changes can't change emptiness.
              const range = tr.changedRange();
              if (!range) {
                return decorations;
              }
              // A split followed by a deletion can shift nested decorations
              // even when the steps cancel out and leave the document intact.
              if (tr.steps.length > 1 && tr.before.eq(tr.doc)) {
                return decorations;
              }
              let { from, to } = range;
              let mapping = tr.mapping;
              if (from === 0 && to === tr.doc.content.size) {
                // y-prosemirror can replace the whole document for one keystroke.
                // Map only the actual diff so unchanged decorations survive.
                const before = tr.before.content;
                const after = tr.doc.content;
                const start = before.findDiffStart(after);
                if (start === null) {
                  return decorations;
                }
                const { a, b } = before.findDiffEnd(after)!;
                // Repeated content can make the common prefix overlap the suffix.
                from = Math.min(start, a, b);
                to = b;
                mapping = new Mapping([
                  new StepMap([from, a - from, b - from]),
                ]);
              }
              return updatePlaceholders(
                tr.doc,
                decorations.map(mapping, tr.doc),
                from,
                to,
              );
            },
          },
          props: {
            decorations: (state) => {
              const { doc, selection } = state;
              const decorations = PLUGIN_KEY.getState(state)!;
              const node = selection.$anchor.parent;
              // One empty block: blockGroup > blockContainer > textblock.
              const attrs =
                doc.content.size === 6 ? emptyDocumentAttrs : fallback;
              if (
                !attrs ||
                !selection.empty ||
                !node.isTextblock ||
                node.content.size !== 0 ||
                node.type.spec.code ||
                byType.get(node.type.name) ||
                !editor.isEditable
              ) {
                return decorations;
              }

              const pos = selection.$anchor.before();
              return decorations.add(doc, [
                Decoration.node(pos, pos + node.nodeSize, attrs),
              ]);
            },
          },
        }),
      ],
    } as const;
  },
);
