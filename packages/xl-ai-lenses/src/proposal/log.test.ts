import { describe, expect } from "vite-plus/test";

import { hasOpenChanges, openEntries } from "./log.js";
import type { Entry, Proposal } from "./types.js";

// What the log says without a replay. The operations of the entries are
// empty: these functions read only the type of each entry.

/** A proposal with these entries: the functions do not read its origin. */
function log(...entries: Entry[]): Proposal {
  return { origin: [], entries };
}

const toolCall: Entry = {
  type: "tool-call",
  toolCallId: "call-1",
  reason: "A reason.",
  operations: [],
};
const accept: Entry = { type: "accept", operations: [] };
const reject: Entry = { type: "reject", operations: [] };
const reviewEnd: Entry = { type: "review-end" };
const outsideChange: Entry = { type: "outside-change", operations: [] };

describe("openEntries", () => {
  it("gives each entry of a proposal with no end of a review", () => {
    const entries = [toolCall, accept];

    expect(openEntries(log(...entries))).toEqual(entries);
  });

  it("gives the entries after the last end of a review", () => {
    const proposal = log(
      toolCall,
      accept,
      reviewEnd,
      reviewEnd,
      outsideChange,
      toolCall,
    );

    expect(openEntries(proposal)).toEqual([outsideChange, toolCall]);
  });
});

describe("hasOpenChanges", () => {
  it("is false for a proposal with no tool call", () => {
    expect(hasOpenChanges(log())).toBe(false);
    expect(hasOpenChanges(log(outsideChange))).toBe(false);
  });

  it("is true from a tool call to the end of its review, also after a decision on a part of the changes", () => {
    expect(hasOpenChanges(log(toolCall))).toBe(true);
    expect(hasOpenChanges(log(toolCall, accept, reject))).toBe(true);
  });

  it("is false after the end of a review, until the next tool call", () => {
    const ended = [toolCall, accept, reviewEnd];

    expect(hasOpenChanges(log(...ended))).toBe(false);
    expect(hasOpenChanges(log(...ended, outsideChange))).toBe(false);
    expect(hasOpenChanges(log(...ended, outsideChange, toolCall))).toBe(true);
  });

  it("reads a proposal that went through JSON", () => {
    const kept = JSON.parse(JSON.stringify(log(toolCall))) as Proposal;

    expect(hasOpenChanges(kept)).toBe(true);
  });
});
