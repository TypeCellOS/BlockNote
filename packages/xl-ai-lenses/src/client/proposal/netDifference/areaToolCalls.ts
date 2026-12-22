import type { BlockNoteEditor } from "@blocknote/core";
import { EditorState } from "prosemirror-state";

import {
  blockIdsOf,
  type ChangeEntry,
  documentsOfOpenReview,
  operationsTo,
  type Proposal,
} from "../../../proposal/index.js";
import { displayOf } from "./showProposal.js";
import {
  type AreaSuggestion,
  areasOfDocument,
  type DisplayArea,
  type DocumentRange,
} from "./suggestions.js";

// The tool calls of each area of the display. The reasons of an area are
// the reasons of its tool calls.
//
// The display shows the net change of all entries (see `showProposal`),
// thus a suggestion does not tell which tool call made it. The rule here
// uses the sequence of the displays: the editor shows the changes again
// after each tool call and after each decision. A suggestion that is the
// same in two displays keeps its tool calls. A new or changed suggestion
// gets the tool call that changed it, and the tool calls of the suggestions
// that it replaces. An area has the tool calls of its suggestions.
//
// REVIEW: a decision to check. The rule compares two displays that are
// next to each other. It does not keep where each tool call changed the
// text. Three forms that keep those positions were built and measured:
// they are larger, and not more exact (see `proposal/ARCHITECTURE.md`,
// "The positions of each tool call, for the reasons").

/**
 * A suggestion of the display, with the tool calls that made it (their
 * IDs).
 *
 * @internal
 */
export type SuggestionWithToolCalls = AreaSuggestion & { toolCalls: string[] };

/**
 * An area of the display, with the tool calls of each of its suggestions.
 *
 * @internal
 */
export type AreaWithToolCalls = {
  id: number;
  suggestions: SuggestionWithToolCalls[];
};

/**
 * The tool calls that made the changes of an area: those of its
 * suggestions, each one time.
 *
 * @internal
 */
export function toolCallsOf(area: AreaWithToolCalls): string[] {
  return [
    ...new Set(area.suggestions.flatMap((suggestion) => suggestion.toolCalls)),
  ];
}

/**
 * The areas of the display after an entry, with the tool calls of each
 * suggestion. `before`: the areas of the display before the entry. `areas`:
 * the areas of the display after it.
 *
 * - A suggestion that is the same in the two displays keeps its tool calls.
 * - Each other suggestion is new or changed. It gets the tool calls of each
 *   suggestion that is gone and that it replaces: the two touch, or one of
 *   them is a place of the block of the other (the changes of a block go
 *   with the block when the display shows it at a different place).
 * - If a suggestion that is gone has no such suggestion, each new or
 *   changed suggestion in one of its blocks gets its tool calls: no tool
 *   call goes away without a decision.
 * - The tool call of the entry (a decision has none) goes to each new or
 *   changed suggestion in a block that the tool call changed, and to each
 *   one that has no tool call then.
 *
 * @internal
 */
export function areasAfterEntry(
  before: readonly AreaWithToolCalls[],
  areas: readonly DisplayArea[],
  entry: ChangeEntry,
): AreaWithToolCalls[] {
  // The places of the suggestions are compared in the document that the
  // entry did not change: an accept changes the document, and each other
  // entry changes the proposal document.
  const side: Side = entry.type === "accept" ? "inProposal" : "inDocument";
  const old = before.flatMap((area) => area.suggestions);
  const shown = areas.flatMap((area) => area.suggestions);
  const kept = new Map(
    old.map((suggestion) => [keyOf(suggestion, side), suggestion.toolCalls]),
  );
  const now = new Set(shown.map((suggestion) => keyOf(suggestion, side)));
  const changed = shown.filter(
    (suggestion) => !kept.has(keyOf(suggestion, side)),
  );

  const toolCalls = new Map<AreaSuggestion, string[]>();
  for (const suggestion of changed) {
    toolCalls.set(suggestion, []);
  }
  for (const gone of old.filter((each) => !now.has(keyOf(each, side)))) {
    for (const suggestion of targetsOf(gone, changed, side)) {
      toolCalls.get(suggestion)?.push(...gone.toolCalls);
    }
  }
  if (entry.type === "tool-call") {
    const blocks = new Set(entry.operations.flatMap(blockIdsOf));
    for (const [suggestion, calls] of toolCalls) {
      // A suggestion with no tool call gets it too: the display can show
      // the move of one block as the move of the block next to it, which
      // the tool call did not name.
      if (
        calls.length === 0 ||
        suggestion.blockIds.some((id) => blocks.has(id))
      ) {
        calls.push(entry.toolCallId);
      }
    }
  }
  return areas.map(({ id, suggestions }) => ({
    id,
    suggestions: suggestions.map((suggestion) => ({
      ...suggestion,
      toolCalls: kept.get(keyOf(suggestion, side)) ?? [
        ...new Set(toolCalls.get(suggestion)),
      ],
    })),
  }));
}

/**
 * The areas of the open review of a proposal, each with its tool calls:
 * the result of `areasAfterEntry` for each entry of the review, from the
 * log. For a review that the editor did not see from its start (after a
 * reload of the page, or a review that a run without an editor made).
 *
 * It makes the display of each entry again, on documents that are in no
 * editor. `editor` gives only its schema.
 *
 * @internal
 */
export function areasFromLog(
  editor: BlockNoteEditor<any, any, any>,
  proposal: Proposal,
): AreaWithToolCalls[] {
  // REVIEW: a decision to check. The cost is one display for each tool call
  // and each decision of the open review. Measured for 30 tool calls:
  // 170 ms on 400 paragraphs, and 0.9 s on 4 000 paragraphs. The other
  // option is to keep the tool calls of each area in the kept proposal:
  // then they are not a function of the log.
  let areas: AreaWithToolCalls[] = [];
  for (const moment of documentsOfOpenReview(editor.schema, proposal)) {
    const { entry, forkPoint, proposalDocument } = moment;
    // The schema of the editor of the app has the suggestion marks.
    const doc = editor.pmSchema.nodeFromJSON(
      forkPoint.prosemirrorState.doc.toJSON(),
    );
    const display = displayOf(
      EditorState.create({ doc }),
      operationsTo(forkPoint, proposalDocument.document),
    );
    areas = areasAfterEntry(areas, areasOfDocument(display.doc), entry);
  }
  return areas;
}

/** One of the two documents of a proposal: the range of a suggestion in it. */
type Side = "inDocument" | "inProposal";

/**
 * What makes a suggestion the same suggestion in two displays: its content,
 * and its place in one of the two documents.
 */
function keyOf(suggestion: AreaSuggestion, side: Side): string {
  return JSON.stringify([suggestion.content, suggestion[side].from]);
}

/**
 * The new or changed suggestions that get the tool calls of a suggestion
 * that is gone: the suggestions that replace it, or else the suggestions in
 * one of its blocks.
 */
function targetsOf(
  gone: AreaSuggestion,
  changed: readonly AreaSuggestion[],
  side: Side,
): AreaSuggestion[] {
  const replacing = changed.filter(
    (suggestion) =>
      touch(gone[side], suggestion[side]) ||
      isPlaceOf(gone, suggestion) ||
      isPlaceOf(suggestion, gone),
  );
  if (replacing.length > 0) {
    return replacing;
  }
  // REVIEW: a decision to check. The display can show the same change at a
  // different place after a change next to it: for a new word after a word
  // that a later tool call removes, the space between them moves from one
  // side of the suggestion to the other. Then the suggestion of before
  // touches no suggestion. Without this second rule, 8 of 1 030 areas of
  // the probe missed a tool call. With it, an area of the block can get
  // one too many.
  return changed.filter((suggestion) => sameBlock(gone, suggestion));
}

/** True if the two ranges have a position in common. */
function touch(one: DocumentRange, two: DocumentRange): boolean {
  return one.from <= two.to && two.from <= one.to;
}

/** True if `place` is a place of the block of the other suggestion: its insertion or its removal. */
function isPlaceOf(place: AreaSuggestion, other: AreaSuggestion): boolean {
  return place.place && sameBlock(place, other);
}

function sameBlock(one: AreaSuggestion, two: AreaSuggestion): boolean {
  return one.blockIds.some((id) => two.blockIds.includes(id));
}
