import {
  applyOperations,
  type BlockOperation,
} from "@blocknote/xl-ai/text-lens";
import { transformToSuggestionTransaction } from "@handlewithcare/prosemirror-suggest-changes";
import type { Node } from "prosemirror-model";
import { EditorState } from "prosemirror-state";

import { areaOf, isSuggestion, numberAreas } from "../areas.js";
import { appliedOf, decidedDocument } from "../display.js";
import { withFirstValues, withoutStyleSteps } from "./libraryCorrections.js";
import { withoutPairs } from "./pairs.js";
import {
  recorded,
  type ToolCalls,
  withMovedBlocks,
  withoutGone,
} from "./toolCalls.js";

// The marked view of a review.
//
// The marked view is the document of the app with each open change of the
// agent as a suggestion of the library prosemirror-suggest-changes. It is
// what the editor shows. It is not stored: it is made from the log, one
// entry at a time (see `viewFromLog.ts`). A tool call is transformed into
// suggestions on the view of the entries before it. Thus a suggestion stays
// from one tool call to the next, and a table keeps the tool calls of each
// suggestion (see `toolCalls.ts`).
//
// Two forms of the view hold after each entry:
// - with each suggestion reverted, it is the document of the app (the fork
//   point);
// - with each suggestion applied, it is the proposal document.

/**
 * The marked view of a review.
 *
 * @internal
 */
export type MarkedView = {
  /** The document with the suggestions. Each suggestion has the number of its area (see `numberAreas`). */
  doc: Node;
  /** The tool calls of each suggestion of the document. */
  toolCalls: ToolCalls;
};

/**
 * The view of a document with no open change.
 *
 * @internal
 */
export function viewWithoutChanges(doc: Node): MarkedView {
  return { doc, toolCalls: new Map() };
}

/**
 * The view after a tool call. `operations`: the operations of the tool call
 * on the proposal document, in the form of the lens.
 *
 * @internal
 */
export function viewAfterToolCall(
  view: MarkedView,
  operations: BlockOperation[],
  toolCallId: string,
): MarkedView {
  let { doc, toolCalls } = view;
  // The agent writes on the proposal document: the view with each
  // suggestion applied. The steps of the tool call are steps on that
  // document.
  let applied = appliedOf(doc);
  const change = EditorState.create({ doc: applied.doc }).tr;
  applyOperations(change, operations);
  for (const [index, step] of withoutStyleSteps(change).entries()) {
    if (index > 0) {
      // The step before this one changed the view.
      applied = appliedOf(doc);
    }
    // The view has the removed content, and the proposal document does not.
    // Thus the step is mapped back through the change that applies the
    // suggestions.
    const translated = step.map(applied.mapping.invert());
    if (translated === null) {
      throw new Error("A step of a tool call has no place in the marked view");
    }
    const state = EditorState.create({ doc });
    // The library gives a suggestion that touches an older suggestion the
    // ID of the older one. Each other suggestion of the step gets this ID.
    const id = Math.max(0, ...toolCalls.keys()) + 1;
    const tracked = transformToSuggestionTransaction(
      state.tr.step(translated),
      state,
      () => id,
    );
    const next = withFirstValues(doc, tracked.doc, id);
    toolCalls = recorded(toolCalls, doc, next, toolCallId);
    doc = next;
  }
  doc = withoutPairs(doc);
  toolCalls = withMovedBlocks(doc, withoutGone(toolCalls, doc));
  return numbered({ doc, toolCalls });
}

/**
 * The view after a decision of the user on one area: `apply` for an accept,
 * `revert` for a reject. The other areas stay open. `copies` and `copyIds`:
 * the copies of a moved block (see `decidedDocument`).
 *
 * @internal
 */
export function viewAfterDecision(
  view: MarkedView,
  area: number,
  resolution: "apply" | "revert",
  copyIds?: ReadonlyMap<string, string>,
): { view: MarkedView; copies: Map<string, string> } {
  const { doc, copies } = decidedDocument(view.doc, area, resolution, copyIds);
  // The suggestions of the area are gone from the document.
  const toolCalls = withoutGone(view.toolCalls, doc);
  return { view: numbered({ doc, toolCalls }), copies };
}

/**
 * The areas of a view, in the sequence of the document: the number of each
 * area, with the tool calls of its suggestions (each one time).
 *
 * @internal
 */
export function areasOfView(
  view: MarkedView,
): { id: number; toolCalls: string[] }[] {
  const areas = new Map<number, Set<string>>();
  view.doc.descendants((node) => {
    for (const mark of node.marks.filter(isSuggestion)) {
      const calls = areas.get(areaOf(mark)) ?? new Set();
      areas.set(areaOf(mark), calls);
      for (const call of view.toolCalls.get(mark.attrs.id) ?? []) {
        calls.add(call);
      }
    }
    return true;
  });
  return [...areas]
    .map(([id, calls]) => ({ id, toolCalls: [...calls] }))
    .sort((a, b) => a.id - b.id);
}

/** The view with the number of the area on each suggestion (see `numberAreas`). */
function numbered(view: MarkedView): MarkedView {
  const tr = EditorState.create({ doc: view.doc }).tr;
  numberAreas(tr);
  return { doc: tr.doc, toolCalls: view.toolCalls };
}
