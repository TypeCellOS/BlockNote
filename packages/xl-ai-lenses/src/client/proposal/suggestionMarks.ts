import {
  BLOCK_LEVEL_SUGGESTION_GROUP,
  createExtension,
  NON_FORMATTING_MARK_GROUP,
} from "@blocknote/core";
import { Mark } from "@tiptap/core";
import type { MarkSpec } from "prosemirror-model";

// The three marks that show a suggestion: `insertion`, `deletion` and
// `modification`. They are the marks of
// `@handlewithcare/prosemirror-suggest-changes`, as Tiptap marks, so that
// BlockNote can use them.
//
// A copy of `AttributionMarksExtension` of `@blocknote/xl-ai`
// (`src/prosemirror/AttributionMarks.ts`). Decided by the user on 27
// November 2026: the document agent does not depend on the AI extension of
// `xl-ai` for its display. The marks of the two copies have the same names,
// thus an editor must not have the two extensions. Put a change of one copy
// into the other copy too.
//
// Each mark has two groups. `BLOCK_LEVEL_SUGGESTION_GROUP` lets the mark be
// on a block node (see `suggestionMarks` of core): then a full block, for
// example a table row, shows as inserted. `NON_FORMATTING_MARK_GROUP` lets
// the mark be on the text of a "plain" block, for example a code block (see
// `nonFormattingMarks` of core).
//
// Tiptap does not use the `validate` of an attribute (ProseMirror does).

const SuggestionAddMark = Mark.create({
  name: "insertion",
  inclusive: false,
  excludes: "deletion modification insertion",
  group: `${BLOCK_LEVEL_SUGGESTION_GROUP} ${NON_FORMATTING_MARK_GROUP}`,
  addAttributes() {
    return {
      id: { default: null, validate: "number" },
      area: { default: null, validate: "number|null" },
    };
  },
  extendMarkSchema(extension) {
    if (extension.name !== "insertion") {
      return {};
    }
    return {
      blocknoteIgnore: true,
      inclusive: false,

      toDOM(mark, inline) {
        return [
          "ins",
          {
            "data-id": String(mark.attrs["id"]),
            "data-area": String(mark.attrs["area"]),
            "data-inline": String(inline),
            // "contents", so that the mark also works for a table row.
            ...(!inline && { style: "display: contents" }),
          },
          0,
        ];
      },
      parseDOM: [
        {
          tag: "ins",
          getAttrs(node) {
            if (!node.dataset["id"]) {
              return false;
            }
            return {
              id: parseInt(node.dataset["id"], 10),
            };
          },
        },
      ],
    } satisfies MarkSpec;
  },
});

const SuggestionDeleteMark = Mark.create({
  name: "deletion",
  inclusive: false,
  excludes: "insertion modification deletion",
  group: `${BLOCK_LEVEL_SUGGESTION_GROUP} ${NON_FORMATTING_MARK_GROUP}`,
  addAttributes() {
    return {
      id: { default: null, validate: "number" },
      area: { default: null, validate: "number|null" },
    };
  },
  extendMarkSchema(extension) {
    if (extension.name !== "deletion") {
      return {};
    }
    return {
      blocknoteIgnore: true,
      inclusive: false,

      toDOM(mark, inline) {
        return [
          "del",
          {
            "data-id": String(mark.attrs["id"]),
            "data-area": String(mark.attrs["area"]),
            "data-inline": String(inline),
            // "contents", so that the mark also works for a table row.
            ...(!inline && { style: "display: contents" }),
          },
          0,
        ];
      },
      parseDOM: [
        {
          tag: "del",
          getAttrs(node) {
            if (!node.dataset["id"]) {
              return false;
            }
            return {
              id: parseInt(node.dataset["id"], 10),
            };
          },
        },
      ],
    } satisfies MarkSpec;
  },
});

const SuggestionModificationMark = Mark.create({
  name: "modification",
  inclusive: false,
  excludes: "deletion insertion",
  group: `${BLOCK_LEVEL_SUGGESTION_GROUP} ${NON_FORMATTING_MARK_GROUP}`,
  addAttributes() {
    return {
      id: { default: null, validate: "number" },
      area: { default: null, validate: "number|null" },
      type: { validate: "string" },
      attrName: { default: null, validate: "string|null" },
      // The default is `undefined`, not `null`: an attribute of a block can
      // have no value (the start number of a numbered list), and a revert
      // must give it no value again. ProseMirror gives an attribute with
      // the value `undefined` the default of the mark.
      previousValue: { default: undefined },
      newValue: { default: undefined },
    };
  },
  extendMarkSchema(extension) {
    if (extension.name !== "modification") {
      return {};
    }
    return {
      blocknoteIgnore: true,
      inclusive: false,
      toDOM(mark, inline) {
        return [
          inline ? "span" : "div",
          {
            "data-type": "modification",
            "data-id": String(mark.attrs["id"]),
            "data-area": String(mark.attrs["area"]),
            "data-mod-type": mark.attrs["type"] as string,
            "data-mod-prev-val": JSON.stringify(mark.attrs["previousValue"]),
            "data-mod-new-val": JSON.stringify(mark.attrs["newValue"]),
          },
          0,
        ];
      },
      parseDOM: [
        {
          tag: "span[data-type='modification']",
          getAttrs(node) {
            if (!node.dataset["id"]) {
              return false;
            }
            return {
              id: parseInt(node.dataset["id"], 10),
              type: node.dataset["modType"],
              previousValue: node.dataset["modPrevVal"],
              newValue: node.dataset["modNewVal"],
            };
          },
        },
        {
          tag: "div[data-type='modification']",
          getAttrs(node) {
            if (!node.dataset["id"]) {
              return false;
            }
            return {
              id: parseInt(node.dataset["id"], 10),
              type: node.dataset["modType"],
              previousValue: node.dataset["modPrevVal"],
            };
          },
        },
      ],
    } satisfies MarkSpec;
  },
});

/**
 * The three suggestion marks as one BlockNote extension. An editor that
 * shows a proposal needs it (see `showProposal`): the extension of the
 * proposal adds it.
 *
 * @internal
 */
export const DocumentAgentSuggestionMarks = createExtension(() => ({
  key: "documentAgentSuggestionMarks",
  tiptapExtensions: [
    SuggestionAddMark,
    SuggestionDeleteMark,
    SuggestionModificationMark,
  ],
}));
