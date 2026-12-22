import { BlockNoteEditor } from "@blocknote/core";
import { describe, expect } from "vite-plus/test";

import type { ChangeEntry, Proposal } from "../../../proposal/index.js";
import {
  acceptEntry,
  documentsOf,
  rejectEntry,
  toolCall,
  withTexts,
  write,
} from "../../../testUtilEntries.js";
import { DocumentAgentSuggestionMarks } from "../suggestionMarks.js";
import {
  areasAfterEntry,
  areasFromLog,
  type AreaWithToolCalls,
  toolCallsOf as toolCallsOfArea,
} from "./areaToolCalls.js";
import type { AreaSuggestion, DisplayArea } from "./suggestions.js";

// The tool calls of each area. The tests of `areasAfterEntry` use areas as
// data: a test names the place of each suggestion in the two documents. The
// tests of the document agent extension have the same rule with an editor
// (`branch.browser.test.ts`, "the reasons of an area").
//
// In these tests, each block has a size of 100 in the two documents: block
// `p` starts at 0, block `q` at 100, and block `r` at 200.

const blockStart: Record<string, number> = { p: 0, q: 100, r: 200 };

/** The place of a suggestion in its block, in each of the two documents. */
type Place = { inDocument: number; inProposal: number };

/** An inserted text in block `p`: it has no size in the document. */
function inserted(text: string, at: Place, blockId = "p"): AreaSuggestion {
  const start = blockStart[blockId];
  return {
    blockIds: [blockId],
    place: false,
    content: `insertion ${text}`,
    inDocument: range(start + at.inDocument, 0),
    inProposal: range(start + at.inProposal, text.length),
  };
}

/** A removed text in block `p`: it has no size in the proposal document. */
function removed(text: string, at: Place, blockId = "p"): AreaSuggestion {
  const start = blockStart[blockId];
  return {
    blockIds: [blockId],
    place: false,
    content: `deletion ${text}`,
    inDocument: range(start + at.inDocument, text.length),
    inProposal: range(start + at.inProposal, 0),
  };
}

/** A change of the type of a block: it has the range of the block. */
function newType(blockId: string): AreaSuggestion {
  const start = blockStart[blockId];
  return {
    blockIds: [blockId],
    place: false,
    content: "modification",
    inDocument: range(start, 100),
    inProposal: range(start, 100),
  };
}

/** A new block at a position, a place of the block: it has no size in the document. */
function newBlock(blockId: string, at: Place): AreaSuggestion {
  return {
    blockIds: [blockId],
    place: true,
    content: "insertion of a block",
    inDocument: range(at.inDocument, 0),
    inProposal: range(at.inProposal, 100),
  };
}

/** A removed block at a position, a place of the block: it has no size in the proposal document. */
function removedBlock(blockId: string, at: Place): AreaSuggestion {
  return {
    blockIds: [blockId],
    place: true,
    content: "deletion of a block",
    inDocument: range(at.inDocument, 100),
    inProposal: range(at.inProposal, 0),
  };
}

function range(from: number, size: number) {
  return { from, to: from + size };
}

function area(id: number, ...suggestions: AreaSuggestion[]): DisplayArea {
  return { id, suggestions };
}

/** An area of the display before an entry: each of its suggestions has these tool calls. */
function withToolCalls(
  shown: DisplayArea,
  ...toolCalls: string[]
): AreaWithToolCalls {
  return {
    id: shown.id,
    suggestions: shown.suggestions.map((suggestion) => ({
      ...suggestion,
      toolCalls,
    })),
  };
}

/** A tool call that changed these blocks. */
function toolCallEntry(toolCallId: string, ...blockIds: string[]): ChangeEntry {
  return {
    type: "tool-call",
    toolCallId,
    reason: "",
    operations: blockIds.map((id) => ({ type: "update", id, update: {} })),
  };
}

/** The tool calls of each area, in the sequence of the areas. */
function toolCallsOf(areas: AreaWithToolCalls[]): string[][] {
  return areas.map((each) => toolCallsOfArea(each).sort(byText));
}

function byText(one: string, two: string): number {
  return one.localeCompare(two);
}

describe("areasAfterEntry: after a tool call", () => {
  it("gives a new area the tool call", () => {
    const areas = [area(1, inserted("new", { inDocument: 4, inProposal: 4 }))];

    const after = areasAfterEntry([], areas, toolCallEntry("call-1", "p"));

    expect(after).toEqual([withToolCalls(areas[0], "call-1")]);
  });

  it("keeps the tool calls of an area that is the same, also with a new number and a new place in the proposal document", () => {
    const before = [
      withToolCalls(
        area(1, inserted("one", { inDocument: 10, inProposal: 10 })),
        "call-1",
      ),
    ];
    // The second tool call wrote "zero " at the start of the block.
    const areas = [
      area(1, inserted("zero ", { inDocument: 0, inProposal: 0 })),
      area(2, inserted("one", { inDocument: 10, inProposal: 15 })),
    ];

    const after = areasAfterEntry(before, areas, toolCallEntry("call-2", "p"));

    expect(toolCallsOf(after)).toEqual([["call-2"], ["call-1"]]);
  });

  it("gives a changed area its tool calls and the new tool call", () => {
    const before = [
      withToolCalls(
        area(1, inserted("one", { inDocument: 10, inProposal: 10 })),
        "call-1",
      ),
    ];
    const areas = [
      area(1, inserted("one two", { inDocument: 10, inProposal: 10 })),
    ];

    const after = areasAfterEntry(before, areas, toolCallEntry("call-2", "p"));

    expect(toolCallsOf(after)).toEqual([["call-1", "call-2"]]);
  });

  it("gives an area that joins two areas the tool calls of the two", () => {
    const before = [
      withToolCalls(
        area(1, inserted("one", { inDocument: 4, inProposal: 4 })),
        "call-1",
      ),
      withToolCalls(
        area(2, inserted("two", { inDocument: 9, inProposal: 12 })),
        "call-2",
      ),
    ];
    // The third tool call removed the text between the two insertions.
    const areas = [
      area(
        1,
        inserted("one", { inDocument: 4, inProposal: 4 }),
        removed(" and ", { inDocument: 4, inProposal: 7 }),
        inserted("two", { inDocument: 9, inProposal: 7 }),
      ),
    ];

    const after = areasAfterEntry(before, areas, toolCallEntry("call-3", "p"));

    expect(toolCallsOf(after)).toEqual([["call-1", "call-2", "call-3"]]);
  });

  it("does not give a changed area the tool calls of an area that it does not touch", () => {
    const before = [
      withToolCalls(
        area(1, inserted("one", { inDocument: 4, inProposal: 4 })),
        "call-1",
      ),
      withToolCalls(
        area(2, inserted("two", { inDocument: 20, inProposal: 23 })),
        "call-2",
      ),
    ];
    const areas = [
      area(1, inserted("one", { inDocument: 4, inProposal: 4 })),
      area(2, inserted("three", { inDocument: 20, inProposal: 23 })),
    ];

    const after = areasAfterEntry(before, areas, toolCallEntry("call-3", "p"));

    expect(toolCallsOf(after)).toEqual([["call-1"], ["call-2", "call-3"]]);
  });

  it("gives each of two changed areas of one block only the tool calls of the area that it touches", () => {
    const before = [
      withToolCalls(
        area(1, inserted("one", { inDocument: 4, inProposal: 4 })),
        "call-1",
      ),
      withToolCalls(
        area(2, inserted("two", { inDocument: 20, inProposal: 23 })),
        "call-2",
      ),
    ];
    // The third tool call changed the two insertions. An insertion has no
    // size in the document: the area of before and the area of after have
    // only one position in common.
    const areas = [
      area(1, inserted("one more", { inDocument: 4, inProposal: 4 })),
      area(2, inserted("two more", { inDocument: 20, inProposal: 28 })),
    ];

    const after = areasAfterEntry(before, areas, toolCallEntry("call-3", "p"));

    expect(toolCallsOf(after)).toEqual([
      ["call-1", "call-3"],
      ["call-2", "call-3"],
    ]);
  });

  it("keeps the tool calls of each of two areas with the same change at two places", () => {
    const one = area(1, inserted("new", { inDocument: 4, inProposal: 4 }, "p"));
    const two = area(2, inserted("new", { inDocument: 4, inProposal: 4 }, "q"));
    const before = [withToolCalls(one, "call-1"), withToolCalls(two, "call-2")];
    const areas = [
      one,
      two,
      area(3, inserted("more", { inDocument: 0, inProposal: 0 }, "r")),
    ];

    const after = areasAfterEntry(before, areas, toolCallEntry("call-3", "r"));

    expect(toolCallsOf(after)).toEqual([["call-1"], ["call-2"], ["call-3"]]);
  });

  it("keeps the tool calls of a suggestion that is the same in an area with a new suggestion", () => {
    const before = [
      withToolCalls(
        area(1, inserted("one", { inDocument: 4, inProposal: 4 })),
        "call-1",
      ),
    ];
    // The second tool call changed the type of the block: the area has one
    // more suggestion, with the range of the block. Only that suggestion
    // gets the tool call.
    const areas = [
      area(1, newType("p"), inserted("one", { inDocument: 4, inProposal: 4 })),
    ];

    const after = areasAfterEntry(before, areas, toolCallEntry("call-2", "p"));

    expect(toolCallsOf(after)).toEqual([["call-1", "call-2"]]);
    expect(after[0].suggestions.map(({ toolCalls }) => toolCalls)).toEqual([
      ["call-2"],
      ["call-1"],
    ]);
  });

  it("gives the tool calls of a suggestion that is gone and touches no suggestion to each changed suggestion of its blocks", () => {
    const before = [
      withToolCalls(
        area(1, inserted("one", { inDocument: 4, inProposal: 4 })),
        "call-1",
      ),
    ];
    // The display shows the change at a different place of block `p`, and
    // a change in block `q`.
    const areas = [
      area(1, inserted("one", { inDocument: 30, inProposal: 30 })),
      area(2, inserted("other", { inDocument: 0, inProposal: 0 }, "q")),
    ];

    const after = areasAfterEntry(
      before,
      areas,
      toolCallEntry("call-2", "p", "q"),
    );

    expect(toolCallsOf(after)).toEqual([["call-1", "call-2"], ["call-2"]]);
  });

  it("gives the tool calls of a suggestion that is gone to no area if no suggestion changed", () => {
    const before = [
      withToolCalls(
        area(1, inserted("one", { inDocument: 4, inProposal: 4 })),
        "call-1",
      ),
      withToolCalls(
        area(2, inserted("two", { inDocument: 20, inProposal: 23 })),
        "call-2",
      ),
    ];
    // The third tool call removed "one" again: its area is gone.
    const areas = [
      area(1, inserted("two", { inDocument: 20, inProposal: 20 })),
    ];

    const after = areasAfterEntry(before, areas, toolCallEntry("call-3", "p"));

    expect(toolCallsOf(after)).toEqual([["call-2"]]);
  });
});

describe("areasAfterEntry: the tool call of the entry", () => {
  // The first tool call made blocks `q` and `r` change places. The display
  // showed this as a move of `q`: a removal at 100, and an insertion at the
  // end of `r`.
  const swap = [
    withToolCalls(
      area(1, removedBlock("q", { inDocument: 100, inProposal: 100 })),
      "call-1",
    ),
    withToolCalls(
      area(2, newBlock("q", { inDocument: 300, inProposal: 200 })),
      "call-1",
    ),
  ];

  it("does not go to an area that the display only shows in a different form: the move of the block next to it", () => {
    // The second tool call wrote a new block at the start. The display now
    // shows the same change of place as a move of `r`.
    const areas = [
      area(1, newBlock("new", { inDocument: 0, inProposal: 0 })),
      area(2, newBlock("r", { inDocument: 100, inProposal: 200 })),
      area(3, removedBlock("r", { inDocument: 200, inProposal: 400 })),
    ];

    const after = areasAfterEntry(swap, areas, toolCallEntry("call-2", "new"));

    expect(toolCallsOf(after)).toEqual([["call-2"], ["call-1"], ["call-1"]]);
  });

  it("goes to an area with no tool call, also if the tool call does not name its block", () => {
    // The tool call moved `r`, and the display shows a move of `q`.
    const areas: DisplayArea[] = swap;

    const after = areasAfterEntry([], areas, toolCallEntry("call-1", "r"));

    expect(toolCallsOf(after)).toEqual([["call-1"], ["call-1"]]);
  });
});

describe("areasAfterEntry: a block that the display shows at a different place", () => {
  // The first tool call wrote a word in block `q`.
  const inPlace = [
    withToolCalls(
      area(1, inserted("word", { inDocument: 4, inProposal: 4 }, "q")),
      "call-1",
    ),
  ];
  // The display shows `q` as a moved block: a removal at its place, and an
  // insertion with the new word after block `r`.
  const moved = [
    area(1, removedBlock("q", { inDocument: 100, inProposal: 100 })),
    area(2, newBlock("q", { inDocument: 300, inProposal: 200 })),
  ];

  it("gives the two places of a block the tool calls of the changes in that block", () => {
    // The second tool call made `r` and the block after it change places.
    const after = areasAfterEntry(inPlace, moved, toolCallEntry("call-2", "r"));

    // The new place does not touch the change of before in the document.
    expect(toolCallsOf(after)).toEqual([["call-1"], ["call-1"]]);
  });

  it("gives a change in a block the tool calls of the places of that block that are gone", () => {
    const before = [
      withToolCalls(moved[0], "call-1"),
      withToolCalls(moved[1], "call-1", "call-2"),
    ];
    // After a decision on a different area, the display shows `q` at its
    // place again, with the new word. The places are those in the proposal
    // document: the new place of before is not at the place of the word.
    const areas = [
      area(1, inserted("word", { inDocument: 4, inProposal: 4 }, "q")),
    ];

    const after = areasAfterEntry(before, areas, acceptEntry([]));

    expect(toolCallsOf(after)).toEqual([["call-1", "call-2"]]);
  });
});

describe("areasAfterEntry: a place of a block that is gone", () => {
  it("gives a change in that block its tool calls, also if a suggestion in a different block touches the place", () => {
    // The display showed `q` as a new block after block `r`.
    const before = [
      withToolCalls(
        area(1, newBlock("q", { inDocument: 300, inProposal: 200 })),
        "call-1",
      ),
    ];
    // After a decision, the display shows `q` at its place, with a new
    // word. A change in `r` is at the place where the new block was.
    const areas = [
      area(1, inserted("word", { inDocument: 4, inProposal: 4 }, "q")),
      area(2, inserted("other", { inDocument: 4, inProposal: 4 }, "r")),
    ];

    const after = areasAfterEntry(before, areas, acceptEntry([]));

    expect(toolCallsOf(after)[0]).toEqual(["call-1"]);
  });
});

describe("areasAfterEntry: after a decision", () => {
  const before = [
    withToolCalls(
      area(1, inserted("new ", { inDocument: 0, inProposal: 0 })),
      "call-1",
    ),
    withToolCalls(
      area(2, inserted("more", { inDocument: 10, inProposal: 14 })),
      "call-2",
    ),
  ];

  it("keeps the tool calls of the other areas after a reject: the places are those in the document", () => {
    // The proposal document does not have "new " now.
    const areas = [
      area(1, inserted("more", { inDocument: 10, inProposal: 10 })),
    ];

    const after = areasAfterEntry(before, areas, rejectEntry([]));

    expect(toolCallsOf(after)).toEqual([["call-2"]]);
  });

  it("keeps the tool calls of the other areas after an accept: the places are those in the proposal document", () => {
    // The document has "new " now.
    const areas = [
      area(1, inserted("more", { inDocument: 14, inProposal: 14 })),
    ];

    const after = areasAfterEntry(before, areas, acceptEntry([]));

    expect(toolCallsOf(after)).toEqual([["call-2"]]);
  });

  it("keeps the tool calls of the area of a moved block whose block is a copy after the decision", () => {
    const moved = [
      withToolCalls(
        area(1, removedBlock("b", { inDocument: 100, inProposal: 100 })),
        "call-1",
      ),
      withToolCalls(
        area(2, newBlock("b", { inDocument: 300, inProposal: 200 })),
        "call-1",
        "call-2",
      ),
    ];
    // The user accepted the new place: the document has the block there
    // now, and the block at the old place is a copy with a new ID.
    const areas = [
      area(1, removedBlock("copy", { inDocument: 100, inProposal: 100 })),
    ];

    const after = areasAfterEntry(
      moved,
      areas,
      acceptEntry([], { copies: { copy: "b" } }),
    );

    expect(toolCallsOf(after)).toEqual([["call-1"]]);
  });
});

describe("areasFromLog", () => {
  /** An editor with the suggestion marks: `areasFromLog` uses its schema. */
  function editorWithMarks() {
    return BlockNoteEditor.create({
      trailingBlock: false,
      extensions: [DocumentAgentSuggestionMarks()],
    });
  }

  /** The block and the tool calls of each area. */
  function summaryOf(areas: AreaWithToolCalls[]) {
    return areas.map((each) => [
      [...new Set(each.suggestions.flatMap(({ blockIds }) => blockIds))],
      toolCallsOfArea(each).sort(byText),
    ]);
  }

  it("gives the areas of the open review, each with its tool calls", () => {
    const { agent, origin } = documentsOf();
    const [title, , p2] = origin.map(({ id }) => id);
    const proposal: Proposal = {
      origin,
      entries: [
        toolCall(write(agent, withTexts(agent, { [title]: "A" })), "call-1"),
        toolCall(write(agent, withTexts(agent, { [p2]: "C" })), "call-2"),
        // The third tool call changes the change of the first one.
        toolCall(write(agent, withTexts(agent, { [title]: "B" })), "call-3"),
      ],
    };

    expect(summaryOf(areasFromLog(editorWithMarks(), proposal))).toEqual([
      [[title], ["call-1", "call-3"]],
      [[p2], ["call-2"]],
    ]);
  });

  it("gives the areas after the decisions of the log, and no area for a review that ended", () => {
    const { agent, app, origin } = documentsOf();
    const [title, , p2] = origin.map(({ id }) => id);
    const first = toolCall(
      write(agent, withTexts(agent, { [title]: "A" })),
      "call-1",
    );
    const second = toolCall(
      write(agent, withTexts(agent, { [p2]: "C" })),
      "call-2",
    );
    // The user accepts the change of the title.
    const accept: ChangeEntry = acceptEntry(
      write(app, withTexts(app, { [title]: "A" })),
    );
    const open: Proposal = {
      origin,
      entries: [first, second, accept],
    };

    expect(summaryOf(areasFromLog(editorWithMarks(), open))).toEqual([
      [[p2], ["call-2"]],
    ]);
    const ended: Proposal = {
      origin,
      entries: [
        ...open.entries,
        acceptEntry(write(app, withTexts(app, { [p2]: "C" }))),
        { type: "review-end" },
      ],
    };
    expect(areasFromLog(editorWithMarks(), ended)).toEqual([]);
  });
});
