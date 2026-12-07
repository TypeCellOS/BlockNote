import { createExtension, type ExtensionOptions } from "@blocknote/core";
import type { Node } from "prosemirror-model";
import { Plugin, PluginKey } from "prosemirror-state";
import { Decoration, DecorationSet } from "prosemirror-view";

import { type AreaText, type ChangeOfNode, textsOfAreas } from "./areaText.js";

// The mark of one area of the display: the editor shows which changes the
// card of an area is about, for example while the pointer is on the card.
// It is a decoration, as the selection of `ShowSelectionExtension` of core:
// the document does not change, and each editor has its own mark. Each mode
// gives the change of each node of its display (`AreaMarkOptions`).

/** The class of each element of the marked area, for the style of the mark. */
const MARKED_CLASS = "bn-document-agent-marked-area";

/** The meta of a transaction that sets the marked area. */
type MarkMeta = { area: number | undefined };

const PLUGIN_KEY = new PluginKey<number | undefined>("documentAgentAreaMark");

/**
 * The options of the mark of one area: what it must know of the display of
 * a mode.
 *
 * @internal
 */
export type AreaMarkOptions = {
  /** The change of each node of a document that the editor shows. */
  changesIn(doc: Node): ChangeOfNode;
};

/**
 * Marks the changes of one area of the display in the editor. The branch
 * of each mode adds it to the editor, with the options of its display. A
 * change of the document ends the mark, because the areas then get new
 * numbers.
 */
export const DocumentAgentAreaMark = createExtension(
  ({ editor, options }: ExtensionOptions<AreaMarkOptions>) => ({
    key: "documentAgentAreaMark",
    prosemirrorPlugins: [
      new Plugin<number | undefined>({
        key: PLUGIN_KEY,
        state: {
          init: () => undefined,
          apply(tr, marked) {
            const meta = tr.getMeta(PLUGIN_KEY) as MarkMeta | undefined;
            if (meta !== undefined) {
              return meta.area;
            }
            if (tr.docChanged) {
              return undefined;
            }
            return marked;
          },
        },
        props: {
          decorations: (state) =>
            decorationsOf(state.doc, options, PLUGIN_KEY.getState(state)),
        },
      }),
    ],
    /** Marks the changes of the area `area` (its `id`), or no change with `undefined`. */
    mark(area: number | undefined) {
      editor.transact((tr) =>
        tr.setMeta(PLUGIN_KEY, { area } satisfies MarkMeta),
      );
    },
    /** Scrolls the editor to the first change of the marked area, if an area is marked. */
    scrollToMark() {
      editor.domElement
        ?.querySelector(`.${MARKED_CLASS}`)
        ?.scrollIntoView({ block: "nearest" });
    },
    /**
     * The text of the changes of each area (by its `id`), for example for the
     * header of the card of an area (see `textsOfAreas`).
     */
    textsOf(): Map<number, AreaText> {
      const { doc } = editor.prosemirrorState;
      return textsOfAreas(doc, options.changesIn(doc));
    },
  }),
);

/**
 * A decoration for each node with a change of the area: on the text of an
 * inline node, and on the node itself for a block.
 */
function decorationsOf(
  doc: Node,
  options: AreaMarkOptions,
  area: number | undefined,
): DecorationSet {
  if (area === undefined) {
    return DecorationSet.empty;
  }
  const changeOf = options.changesIn(doc);
  const decorations: Decoration[] = [];
  const attrs = { class: MARKED_CLASS };
  doc.descendants((node, pos) => {
    if (changeOf(node, pos)?.area === area) {
      const to = pos + node.nodeSize;
      decorations.push(
        node.isInline
          ? Decoration.inline(pos, to, attrs)
          : Decoration.node(pos, to, attrs),
      );
    }
    return true;
  });
  return DecorationSet.create(doc, decorations);
}
