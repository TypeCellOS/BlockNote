import { BlockNoteEditor, type PartialBlock } from "@blocknote/core";
import { computeOperations } from "@blocknote/xl-ai/text-lens";
import { describe, expect, it } from "vite-plus/test";

import { suggestionsOf } from "../../../testUtil.js";
import { documentOf, proposalDocumentOf } from "../display.js";
import { DocumentAgentSuggestionMarks } from "../suggestionMarks.js";
import {
  areasOfView,
  type MarkedView,
  viewAfterDecision,
  viewAfterToolCall,
  viewWithoutChanges,
} from "./view.js";

// The marked view as data, without an editor view. Each test gives the view
// the tool calls as the documents that the agent wants, one after the
// other.

function editorWith(blocks: PartialBlock<any, any, any>[]) {
  return BlockNoteEditor.create({
    initialContent: blocks,
    trailingBlock: false,
    extensions: [DocumentAgentSuggestionMarks()],
  });
}

function start(blocks: PartialBlock<any, any, any>[]): MarkedView {
  return viewWithoutChanges(editorWith(blocks).prosemirrorState.doc);
}

/** The view after a tool call that gives the proposal document these blocks. */
function toolCall(
  view: MarkedView,
  blocks: PartialBlock<any, any, any>[],
  id: string,
): MarkedView {
  const before = editorWith(
    proposalDocumentOf(view.doc) as PartialBlock<any, any, any>[],
  );
  const result = computeOperations(before, { document: blocks as never });
  if (result.error !== undefined) {
    throw new Error(result.error);
  }
  return viewAfterToolCall(view, result.operations, id);
}

function paragraph(
  id: string,
  content: string | { type: "text"; text: string; styles: object }[],
): PartialBlock<any, any, any> {
  return { id, type: "paragraph", content };
}

function texts(blocks: readonly { content?: unknown }[]): string[] {
  return blocks.map(({ content }) =>
    (content as { text: string }[]).map((piece) => piece.text).join(""),
  );
}

describe("the marked view", () => {
  it("has the two documents after each tool call: reverted the document, applied the proposal document", () => {
    let view = start([
      paragraph("a", "One two three."),
      paragraph("b", "Four."),
    ]);

    view = toolCall(
      view,
      [paragraph("a", "One 2 three."), paragraph("b", "Four.")],
      "call-1",
    );
    view = toolCall(
      view,
      [paragraph("b", "Four."), paragraph("a", "One 2 three.")],
      "call-2",
    );

    expect(texts(documentOf(view.doc))).toEqual(["One two three.", "Four."]);
    expect(texts(proposalDocumentOf(view.doc))).toEqual([
      "Four.",
      "One 2 three.",
    ]);
  });

  it("keeps a space next to a removed word after a change of style over that word", () => {
    let view = start([paragraph("a", "a b c")]);

    view = toolCall(view, [paragraph("a", "a  c")], "call-1");
    view = toolCall(
      view,
      [
        paragraph("a", [
          { type: "text", text: "a  c", styles: { bold: true } },
        ]),
      ],
      "call-2",
    );

    expect(texts(proposalDocumentOf(view.doc))).toEqual(["a  c"]);
    expect(texts(documentOf(view.doc))).toEqual(["a b c"]);
  });

  it("keeps the first value of an attribute that two tool calls change: a revert gives the document", () => {
    const block = (
      textAlignment: "left" | "center" | "right",
    ): PartialBlock<any, any, any> => ({
      id: "a",
      type: "paragraph",
      props: { textAlignment },
      content: "Text.",
    });
    let view = start([block("left")]);

    view = toolCall(view, [block("center")], "call-1");
    view = toolCall(view, [block("right")], "call-2");

    expect(documentOf(view.doc)[0].props.textAlignment).toBe("left");
    expect(proposalDocumentOf(view.doc)[0].props.textAlignment).toBe("right");
  });

  it("shows no change of an attribute after a change back to its first value", () => {
    const block = (
      textAlignment: "left" | "center",
    ): PartialBlock<any, any, any> => ({
      id: "a",
      type: "paragraph",
      props: { textAlignment },
      content: "Text.",
    });
    let view = start([block("left")]);

    view = toolCall(view, [block("center")], "call-1");
    view = toolCall(view, [block("left")], "call-2");

    expect(suggestionsOf(view.doc)).toEqual([]);
  });

  it("shows no change after a tool call that takes back a changed word: a removal and an insertion of the same word are a pair", () => {
    let view = start([paragraph("a", "One two three.")]);

    view = toolCall(view, [paragraph("a", "One 2 three.")], "call-1");
    view = toolCall(view, [paragraph("a", "One two three.")], "call-2");

    expect(suggestionsOf(view.doc)).toEqual([]);
    expect(areasOfView(view)).toEqual([]);
  });

  // A limit: the removal of pairs takes only the same words at the start
  // and at the end of a change. The net-difference display shows two
  // changes here ("two" to "2", "four" to "4").
  it("keeps one change if a tool call takes back a word in the middle of a longer change", () => {
    let view = start([paragraph("a", "One two three four five.")]);

    view = toolCall(view, [paragraph("a", "One 2 3 4 five.")], "call-1");
    view = toolCall(view, [paragraph("a", "One 2 three 4 five.")], "call-2");

    expect(suggestionsOf(view.doc)).toEqual([
      "deletion 1: two three four",
      "insertion 1: 2 three 4",
    ]);
    expect(areasOfView(view).map(({ toolCalls }) => toolCalls)).toEqual([
      ["call-1", "call-2"],
    ]);
  });

  it("gives the document and the proposal document after a decision on one area", () => {
    let view = start([paragraph("a", "One two three four five.")]);
    view = toolCall(view, [paragraph("a", "One 2 three 4 five.")], "call-1");

    const accepted = viewAfterDecision(view, 1, "apply").view;
    const rejected = viewAfterDecision(view, 1, "revert").view;

    expect(texts(documentOf(accepted.doc))).toEqual(["One 2 three four five."]);
    expect(texts(proposalDocumentOf(rejected.doc))).toEqual([
      "One two three 4 five.",
    ]);
    expect(areasOfView(accepted)).toEqual([{ id: 1, toolCalls: ["call-1"] }]);
  });
});
