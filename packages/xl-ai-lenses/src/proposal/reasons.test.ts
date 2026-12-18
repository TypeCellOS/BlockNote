import { describe, expect } from "vite-plus/test";

import { blockIdsOf, reasonsOf } from "./reasons.js";
import type { Entry, Proposal } from "./types.js";

// The reasons of tool calls, from the entries of a proposal. The rule that
// gives an area its tool calls has its tests in
// `client/proposal/areaToolCalls.test.ts`.

/** A tool call with this reason: its ID is `call-` and the reason. */
function toolCall(reason: string, toolCallId = `call-${reason}`): Entry {
  return { type: "tool-call", toolCallId, reason, operations: [] };
}

function proposalOf(...entries: Entry[]): Proposal {
  return { origin: [], entries };
}

describe("reasonsOf", () => {
  it("gives the reasons of the tool calls with these IDs, in the sequence of the tool calls", () => {
    const proposal = proposalOf(toolCall("A"), toolCall("B"), toolCall("C"));

    expect(reasonsOf(proposal, ["call-C", "call-A"])).toEqual(["A", "C"]);
    expect(reasonsOf(proposal, [])).toEqual([]);
  });

  it("gives each reason one time, and no empty reason", () => {
    const proposal = proposalOf(
      toolCall("Same.", "call-1"),
      toolCall("", "call-2"),
      toolCall("Same.", "call-3"),
    );

    expect(reasonsOf(proposal, ["call-1", "call-2", "call-3"])).toEqual([
      "Same.",
    ]);
  });

  it("gives no reason of an earlier review: only the tool calls after the last end of a review count", () => {
    const proposal = proposalOf(
      toolCall("Earlier review."),
      { type: "accept", operations: [] },
      { type: "review-end" },
      toolCall("Open review."),
    );

    expect(
      reasonsOf(proposal, ["call-Earlier review.", "call-Open review."]),
    ).toEqual(["Open review."]);
  });
});

describe("blockIdsOf", () => {
  it("gives the block of an update, a move and a delete", () => {
    expect(
      blockIdsOf({ type: "move", id: "a", reference: "b", placement: "after" }),
    ).toEqual(["a"]);
    expect(blockIdsOf({ type: "delete", id: "a" })).toEqual(["a"]);
  });

  it("gives an inserted block with the blocks in it", () => {
    expect(
      blockIdsOf({
        type: "insert",
        block: {
          id: "list",
          type: "bulletListItem",
          props: {},
          content: [],
          children: [
            {
              id: "item",
              type: "bulletListItem",
              props: {},
              content: [],
              children: [],
            },
          ],
        },
        reference: "a",
        placement: "after",
      }),
    ).toEqual(["list", "item"]);
  });
});
