import { type BlockNoteEditor, getNearestBlockPos } from "@blocknote/core";
import {
  findTypeInOtherYdoc,
  SuggestionsExtension,
  yfragmentToBlocks,
} from "@blocknote/core/y";
import type * as Y from "@y/y";

import type { BranchDefinition } from "../branch.js";
import {
  createDocumentAgentExtension,
  type DocumentAgentOptions,
} from "../documentAgentExtension.js";
import type { AgentSelection } from "../selection.js";
import { createSuggestionTarget } from "./target.js";

/** The options of the document agent extension on a document of Yjs 14. */
export type YjsOptions = {
  /** The fragment of the main document: the document of the app. */
  fragment: Y.Node;
  /**
   * The suggestion document of the review: the tool calls of the agent
   * write to it. The app gives the editor the same document in its
   * collaboration (`suggestionDoc`), with a renderer of the two documents,
   * and attributions that give the changes of `agentTransactionOrigin` the
   * user of the agent.
   */
  suggestionDoc: Y.Doc;
};

/** The names of the suggestion marks of core. */
const suggestionMarks = new Set([
  "y-attributed-insert",
  "y-attributed-delete",
  "y-attributed-format",
]);

/**
 * The suggestion document of Yjs 14 as a branch: the tool calls write to
 * the suggestion document, and the editor shows the difference of the main
 * document and the suggestion document as suggestions. A decision is a
 * decision of Yjs: Yjs decides the full run of adjacent suggestions around
 * a place, which is one area of the review.
 *
 * The editor is read-only during the review: an edit of a user inside a
 * suggestion of the agent can give wrong text (found in the rehearsal), and
 * in a review only the agent suggests (see `look.ts`).
 */
function yjsBranch(
  editor: BlockNoteEditor<any, any, any>,
  options: YjsOptions,
): BranchDefinition {
  const suggestionFragment = findTypeInOtherYdoc(
    options.fragment,
    options.suggestionDoc,
  );
  const target = createSuggestionTarget(editor, suggestionFragment);

  function suggestions() {
    return suggestionsOf(editor);
  }

  function mainDocument() {
    return yfragmentToBlocks(editor, options.fragment);
  }

  function hasChanges() {
    return (
      JSON.stringify(mainDocument()) !==
      JSON.stringify(yfragmentToBlocks(editor, suggestionFragment))
    );
  }

  return {
    readOnly: true,
    // The display is the suggestions of core: the collaboration of the
    // editor has them.
    extensions: [],
    target,
    // AGENT-REVIEW (high): The lock of a review is for each editor: only a tab
    // that runs, or that resumed the review when it loaded, is read-only. A
    // tab of a different user that was open before the run stays idle and can
    // edit the main document; when the first user rejects a removal, that edit
    // is lost (the reject accepts a copy, and the copy replaces the block with
    // the edit). With removed text, the edit moves to a wrong place. Probe:
    // prepared-iterations/candidates/opus-review/yjs14/zzProbeIdleTab.browser.test.ts.
    // Also: an idle tab can start a run on the open changes of a different
    // tab: its first change starts a review there. Repair: an idle tab
    // enters the review when the suggestion document gets changes (resume in
    // `onDocumentChange` when `hasChanges()`; about 20 lines), and say the
    // limit: one writer for each document during a review.
    startReview() {
      suggestions().enableSuggestions();
    },
    resumeReview() {
      // The binding gives the editor its document only when the view mounts:
      // before it, the suggestion mode cannot start (the extension asks again
      // at the mount). The suggestion document of an earlier session of the
      // editor fits the main document: Yjs keeps the two together.
      if (editor.headless || !hasChanges()) {
        return false;
      }
      suggestions().enableSuggestions();
      return true;
    },
    selection: () => selectionOfEditor(editor),
    hasChanges,
    // The renderer shows each change of the suggestion document at once.
    show() {},
    // FUTURE: the reasons of the agent for each area.
    areas: () =>
      areasOf(editor).map((range, index) => ({
        id: index + 1,
        reasons: [],
        // An area is in the text of one block.
        lastBlockId: blockIdAt(editor, range.from),
      })),
    // Yjs decides the full run of adjacent suggestions around a place, thus
    // the first place of an area decides the area.
    accept(area) {
      suggestions().applySuggestion(placeOf(editor, area));
    },
    reject(area) {
      // FUTURE: a reject of a deletion inserts a copy of the deleted text
      // (new item IDs), until Yjs has deletions that can be reverted.
      suggestions().revertSuggestion(placeOf(editor, area));
    },
    acceptAll() {
      suggestions().applyAllSuggestions();
    },
    rejectAll() {
      suggestions().revertAllSuggestions();
    },
    endReview() {
      suggestions().disableSuggestions();
    },
    mainDocument,
  };
}

/** The suggestion commands of core in the editor. */
function suggestionsOf(editor: BlockNoteEditor<any, any, any>) {
  const extension = editor.getExtension(SuggestionsExtension);
  if (extension === undefined) {
    throw new Error(
      "The editor has no suggestions extension: give it a collaboration with a suggestion document",
    );
  }
  return extension;
}

/** The first position of the area in the editor. */
function placeOf(editor: BlockNoteEditor<any, any, any>, area: number) {
  const range = areasOf(editor)[area - 1];
  if (range === undefined) {
    throw new Error(`The editor shows no area ${area}`);
  }
  return range.from;
}

/** The ID of the block that has the position of the editor. */
function blockIdAt(editor: BlockNoteEditor<any, any, any>, pos: number) {
  const { node } = getNearestBlockPos(editor.prosemirrorState.doc, pos);
  const id: unknown = node.attrs.id;
  if (typeof id !== "string") {
    throw new Error("A block of the document has no ID");
  }
  return id;
}

/**
 * The ranges of the areas that the editor shows: text with a suggestion
 * mark, with no unchanged text between, in the sequence of the document.
 */
function areasOf(editor: BlockNoteEditor<any, any, any>) {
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

/**
 * The selection of the user in the editor.
 *
 * FUTURE: during a review the editor shows the text that the agent deleted,
 * and this selection has it too.
 */
function selectionOfEditor(
  editor: BlockNoteEditor<any, any, any>,
): AgentSelection {
  const selected = editor.getSelection();
  if (selected === undefined) {
    const { block } = editor.getTextCursorPosition();
    const { $from } = editor.prosemirrorState.selection;
    return {
      type: "cursor",
      block: { ...block, children: [] },
      textBefore: $from.parent.textBetween(0, $from.parentOffset),
    };
  }
  return {
    type: "text",
    text: editor.getSelectedText(),
    blocks: selected.blocks.map((block) => ({ ...block, children: [] })),
  };
}

/**
 * The document agent in an editor on a document of Yjs 14: the changes of
 * the agent are suggestions in a suggestion document (see `YjsOptions`).
 */
export const YjsDocumentAgentExtension = createDocumentAgentExtension<
  YjsOptions & DocumentAgentOptions
>(yjsBranch);
