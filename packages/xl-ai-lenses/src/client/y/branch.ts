import { type BlockNoteEditor, getNearestBlockPos } from "@blocknote/core";
import {
  findTypeInOtherYdoc,
  yfragmentToBlocks,
  yNodeToTransaction,
} from "@blocknote/core/y";
import type * as Y from "@y/y";

import { DocumentAgentAreaMark } from "../areaMark.js";
import type { BranchDefinition } from "../branch.js";
import {
  createDocumentAgentExtension,
  type DocumentAgentOptions,
} from "../documentAgentExtension.js";
import { selectionAfterChange } from "../selection.js";
import type { AgentChanges } from "./agentChanges.js";
import { createDecisions } from "./decisions.js";
import { areasOf, changesOfDocument, suggestionsOf } from "./suggestions.js";
import { reasonsInRange } from "./reasons.js";
import { createSuggestionTarget } from "./target.js";

/** The options of the document agent extension on a document of Yjs 14. */
export type YjsOptions = {
  /** The fragment of the main document: the document of the app. */
  fragment: Y.Node;
  /**
   * The suggestion document of the review: the tool calls of the agent
   * write to it. The app gives the editor the same document in its
   * collaboration (`suggestionDoc`), with a renderer of the two documents.
   */
  suggestionDoc: Y.Doc;
  /**
   * How the change of a tool call gets into the suggestion document, with
   * the agent as its source. It depends on where the app keeps the
   * attributions of the suggestion document (see `localAgentChanges`). The
   * reasons go with the change, as data of the branch (see `reasons.ts`).
   */
  agentChanges: AgentChanges;
};

/**
 * The suggestion document of Yjs 14 as a branch: the tool calls write to
 * the suggestion document, and the editor shows the difference of the main
 * document and the suggestion document as suggestions. A decision is a
 * decision of Yjs: Yjs decides the full run of adjacent suggestions around
 * a place, which is one area of the review.
 *
 * The editor is read-only during the review: an edit of a user inside a
 * suggestion of the agent can give wrong text (found in the rehearsal).
 */
function yjsBranch(
  editor: BlockNoteEditor<any, any, any>,
  options: YjsOptions,
): BranchDefinition {
  const suggestionFragment = findTypeInOtherYdoc(
    options.fragment,
    options.suggestionDoc,
  );
  const target = createSuggestionTarget(
    editor,
    suggestionFragment,
    options.agentChanges,
  );
  const decisions = createDecisions(editor, {
    main: options.fragment,
    suggestion: suggestionFragment,
  });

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
    extensions: [DocumentAgentAreaMark({ changesIn: changesOfDocument })],
    target,
    // AGENT-REVIEW (high): The lock of a review is for each editor: only a tab
    // that runs, or that resumed the review when it loaded, is read-only. A
    // tab of a different user that was open before the run stays idle and can
    // edit the main document; when the first user rejects a removal, that edit
    // is lost (the reject of Yjs removes the block from the main document,
    // see `decideArea`). With removed text, the edit moves to a wrong place.
    // Probe:
    // prepared-iterations/candidates/opus-review/yjs14/zzProbeIdleTab.browser.test.ts.
    // Also: an idle tab can start a run on the open changes of a different
    // tab: its first change starts a review there. Repair: an idle tab
    // enters the review when the suggestion document gets changes (resume in
    // `onDocumentChange` when `hasChanges()`; about 20 lines), and say the
    // limit: one writer for each document during a review.
    // A review shows the suggestion document ("view suggestions" of core),
    // but the editor stays in its editing mode, not in the suggestion mode:
    // an edit of the editor goes into the main document, and it never
    // becomes a suggestion of the user. The changes of the agent come into
    // the suggestion document as updates, thus they stay suggestions.
    startReview() {
      suggestions().viewSuggestions();
    },
    resumeReview() {
      // The binding gives the editor its document only when the view mounts:
      // before it, the view of the suggestions cannot start (the extension
      // asks again at the mount). The suggestion document of an earlier session of the
      // editor fits the main document: Yjs keeps the two together.
      if (editor.headless || !hasChanges()) {
        return false;
      }
      suggestions().viewSuggestions();
      return true;
    },
    // The change from the document that the editor shows to the suggestion
    // document: core renders the suggestion document without attributions
    // and compares it with the shown document.
    selection: () =>
      selectionAfterChange(
        editor,
        yNodeToTransaction(editor.prosemirrorState.tr, suggestionFragment),
      ),
    hasChanges,
    // The renderer shows each change of the suggestion document at once.
    show() {},
    areas: () =>
      areasOf(editor.prosemirrorState.doc).map((range, index) => ({
        id: index + 1,
        reasons: reasonsInRange(editor, options.suggestionDoc, range),
        // The last position in the area: in the text of a block, or in
        // the last new or removed block of the area.
        lastBlockId: blockIdAt(editor, range.to - 1),
      })),
    accept: (area) => decisions.onArea("accept", area),
    reject: (area) => decisions.onArea("reject", area),
    acceptAll: () => decisions.onAll("accept"),
    rejectAll: () => decisions.onAll("reject"),
    endReview() {
      suggestions().disableSuggestions();
    },
    mainDocument,
    onDocumentChange: (listener) => afterChangesOfTask(editor, listener),
  };
}

/**
 * Calls `listener` after the changes of the document of the editor in one
 * task, also of a different editor: the documents are shared, thus a
 * decision or an edit in a different editor comes into this editor as a
 * change of its document, and so do attributions that come late (see
 * `AgentChanges`). The call comes after the task: a decision of this
 * editor is then complete. Gives the function that ends the calls.
 */
function afterChangesOfTask(
  editor: BlockNoteEditor<any, any, any>,
  listener: () => void,
): () => void {
  let scheduled = false;
  let ended = false;
  const stop = editor.onChange(() => {
    if (scheduled) {
      return;
    }
    scheduled = true;
    setTimeout(() => {
      scheduled = false;
      if (!ended) {
        listener();
      }
    }, 0);
  });
  return () => {
    ended = true;
    stop();
  };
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
 * The document agent in an editor on a document of Yjs 14: the changes of
 * the agent are suggestions in a suggestion document (see `YjsOptions`).
 */
export const YjsDocumentAgentExtension = createDocumentAgentExtension<
  YjsOptions & DocumentAgentOptions
>(yjsBranch);
