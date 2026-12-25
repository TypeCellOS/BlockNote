import { Extension } from "@tiptap/core";
import type { Mark, Node } from "prosemirror-model";
import { Plugin, PluginKey } from "prosemirror-state";

import { getYSyncMeta } from "../../api/getYSyncMeta.js";
import { CommentMark } from "../../comments/mark.js";
import { createExtension } from "../../editor/BlockNoteExtension.js";

// Inline content can have props of any name, so this one is unlikely to be taken.
const ATTRIBUTE_NAME = "__blocknoteCommentMarks";

/**
 * Serializes the comment marks of a node. This is a string rather than an array
 * because y-prosemirror compares attribute values by identity.
 */
function serializeCommentMarks(node: Node): string | null {
  const attrs = node.marks
    .filter((mark) => mark.type.name === CommentMark.name)
    .map((mark) => mark.attrs);

  return attrs.length > 0 ? JSON.stringify(attrs) : null;
}

/** Other clients write the value, so it isn't trusted to be well-formed. */
function parseCommentMarks(node: Node): Mark[] {
  let attrs: unknown;
  try {
    attrs = JSON.parse(node.attrs[ATTRIBUTE_NAME]);
  } catch {
    return [];
  }

  return (Array.isArray(attrs) ? attrs : [])
    .filter((attr) => typeof attr?.threadId === "string")
    .map(({ threadId, orphan }) =>
      node.type.schema.mark(CommentMark.name, { threadId, orphan: !!orphan }),
    );
}

/**
 * Keeps comments on inline content without editable content (e.g. mentions) in
 * the Yjs document.
 *
 * y-prosemirror stores the marks of text, but only the attributes of other
 * nodes. A comment mark on such inline content would therefore be lost on
 * reload, and never reach other clients. To prevent that, the marks are mirrored
 * to an attribute, and restored from it when a change comes from Yjs.
 */
export const InlineContentCommentsExtension = createExtension(({ editor }) => {
  const types = Object.values(editor.schema.inlineContentSpecs).flatMap(
    ({ config }) =>
      typeof config === "object" && config.content === "none"
        ? [config.type]
        : [],
  );

  return {
    key: "inlineContentComments",
    tiptapExtensions: [
      Extension.create({
        name: "inlineContentComments",
        addGlobalAttributes() {
          return [
            {
              types,
              attributes: {
                [ATTRIBUTE_NAME]: {
                  default: null,
                  rendered: false,
                  parseHTML: () => null,
                },
              },
            },
          ];
        },
      }),
    ],
    prosemirrorPlugins: [
      new Plugin({
        key: new PluginKey("blocknote-inline-content-comments"),
        appendTransaction(transactions, _oldState, newState) {
          // Without the comments extension there are no marks to mirror, and the
          // attributes must stay as they are for clients that do have it.
          if (
            types.length === 0 ||
            !newState.schema.marks[CommentMark.name] ||
            !transactions.some((transaction) => transaction.docChanged)
          ) {
            return null;
          }

          const isYjsChange = transactions.some(getYSyncMeta);
          const tr = newState.tr;

          newState.doc.descendants((node, pos) => {
            if (!types.includes(node.type.name)) {
              return;
            }

            const marks = serializeCommentMarks(node);
            if (marks === node.attrs[ATTRIBUTE_NAME]) {
              return;
            }

            if (isYjsChange) {
              const end = pos + node.nodeSize;
              tr.removeMark(pos, end, newState.schema.marks[CommentMark.name]);
              for (const mark of parseCommentMarks(node)) {
                tr.addMark(pos, end, mark);
              }
            } else {
              tr.setNodeAttribute(pos, ATTRIBUTE_NAME, marks);
            }
          });

          return tr.docChanged ? tr : null;
        },
      }),
    ],
  } as const;
});
