import {
  BLOCK_LEVEL_SUGGESTION_GROUP,
  createExtension,
  createSuggestionMarkDOM,
  NON_FORMATTING_MARK_GROUP,
  type SuggestionMarkKind,
} from "@blocknote/core";
import { Mark } from "@tiptap/core";
import type { Mark as PMMark, MarkSpec } from "prosemirror-model";

import { AGENT_ATTRIBUTIONS } from "../agentAttributions.js";
import { displayTablesPlugin } from "./display.js";

// The three marks that show a suggestion: `insertion`, `deletion` and
// `modification`. They are the marks of
// `@handlewithcare/prosemirror-suggest-changes`, as Tiptap marks, so that
// BlockNote can use them.
//
// The schema of the marks is a copy of `AttributionMarksExtension` of
// `@blocknote/xl-ai` (`src/prosemirror/AttributionMarks.ts`). Decided by the
// user on 27 November 2026: the document agent does not depend on the AI
// extension of `xl-ai` for its display. The marks of the two copies have the
// same names, thus an editor must not have the two extensions. Put a change
// of the schema of one copy into the other copy too.
//
// The editor shows the marks with the DOM of the suggestion marks of core
// (`createSuggestionMarkDOM`), with the custom attributions of the agent: the
// rules of core and the colors of the agent (`style.css`) style them, as the
// marks of the Yjs 14 mode. `toDOM` stays for a copy of the content.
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
  addMarkView() {
    return agentMarkView(() => "insert");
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

const SuggestionDeleteMark = Mark.create<{
  /** The label of a deleted block (see `createSuggestionMarkDOM` of core). */
  deletedLabel: string | undefined;
}>({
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
  addMarkView() {
    return agentMarkView(() => "delete", this.options.deletedLabel);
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
  addMarkView() {
    // `attr`: a changed attribute of a node. `mark`: a changed mark, for
    // example bold text.
    return agentMarkView((mark) =>
      mark.attrs["type"] === "attr" ? "attributes" : "modification",
    );
  },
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
 * The three suggestion marks as one BlockNote extension, with the plugin
 * that stops the repair of a table of the display (`displayTablesPlugin`).
 * An editor that shows a proposal needs it (see `showProposal`): the
 * extension of the proposal adds it.
 *
 * @internal
 */
export const DocumentAgentSuggestionMarks = createExtension(({ editor }) => ({
  key: "documentAgentSuggestionMarks",
  tiptapExtensions: [
    SuggestionAddMark,
    SuggestionDeleteMark.configure({
      deletedLabel: editor.dictionary.suggestion_changes.deleted,
    }),
    SuggestionModificationMark,
  ],
  prosemirrorPlugins: [displayTablesPlugin()],
}));

/**
 * The view of a suggestion mark in the editor: the DOM of core with the
 * custom attributions of the agent. `kindOf` gives the kind of change of the
 * mark.
 */
function agentMarkView(
  kindOf: (mark: PMMark) => SuggestionMarkKind,
  deletedLabel?: string,
) {
  return ({ mark, inline }: { mark: PMMark; inline: boolean }) =>
    createSuggestionMarkDOM({
      kind: kindOf(mark),
      inline,
      customAttributions: AGENT_ATTRIBUTIONS,
      deletedLabel,
    });
}
