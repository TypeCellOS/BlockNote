import { describe, expect } from "vite-plus/test";

import type { SetupEditor } from "../../../../../tests/src/commands/browser/setupEditor.js";
import type { Entry, Proposal } from "../../proposal/index.js";
import { documentsOf, withTexts, write } from "../../testUtilEntries.js";
import { createReviewDisplay } from "../../testUtilDisplay.js";
import { DocumentAgentSuggestionMarks } from "./suggestionMarks.js";

// The display of a review, without the extension: a test gives it the
// proposal and the two documents of a session. The tests of the display
// with a run of the agent are in `branch.browser.test.ts`.

/** The tests here make no decision on an area. */
function noDecision(): never {
  throw new Error("Not expected: a decision");
}

/**
 * A mounted editor with the test document, and a session that a test
 * changes: `toolCall` adds a tool call to its log, which gives one block
 * of its proposal document a new text.
 */
async function setup(setupEditor: SetupEditor) {
  const { agent, origin } = documentsOf();
  const { editor } = await setupEditor({
    mountType: "dom",
    initialContent: origin,
    trailingBlock: false,
    extensions: [DocumentAgentSuggestionMarks()],
  });
  let proposal: Proposal = { origin, entries: [] };
  /** Adds a tool call that gives one block a new text. */
  function toolCall(reason: string, blockId: string, text: string) {
    const entry: Entry = {
      type: "tool-call",
      toolCallId: `call-${reason}`,
      reason,
      operations: write(agent, withTexts(agent, { [blockId]: text })),
    };
    proposal = { origin, entries: [...proposal.entries, entry] };
  }
  const display = createReviewDisplay(editor, () => ({
    proposal: () => proposal,
    document: () => agent.document,
    forkPoint: () => origin,
    accept: noDecision,
    reject: noDecision,
  }));
  return { display, toolCall, blockIds: origin.map(({ id }) => id) };
}

describe("reviewDisplay", () => {
  it("gives each area the reason of its tool call, one display after each tool call", async ({
    setupEditor,
  }) => {
    const { display, toolCall, blockIds } = await setup(setupEditor);

    toolCall("First.", blockIds[0], "A");
    display.show();
    toolCall("Second.", blockIds[2], "C");
    display.show();

    expect(display.areas()).toEqual([
      { id: 1, reasons: ["First."], lastBlockId: blockIds[0] },
      { id: 2, reasons: ["Second."], lastBlockId: blockIds[2] },
    ]);
  });

  it("gives each area the reason of its tool call, also if two tool calls came before one display", async ({
    setupEditor,
  }) => {
    const { display, toolCall, blockIds } = await setup(setupEditor);

    toolCall("First.", blockIds[0], "A");
    toolCall("Second.", blockIds[2], "C");
    display.show();

    expect(display.areas()).toEqual([
      { id: 1, reasons: ["First."], lastBlockId: blockIds[0] },
      { id: 2, reasons: ["Second."], lastBlockId: blockIds[2] },
    ]);
  });

  it("gives an area the reasons of the two tool calls that changed its block, one display after each tool call", async ({
    setupEditor,
  }) => {
    const { display, toolCall, blockIds } = await setup(setupEditor);

    toolCall("First.", blockIds[0], "A");
    display.show();
    toolCall("Second.", blockIds[0], "B");
    display.show();

    expect(display.areas()).toEqual([
      { id: 1, reasons: ["First.", "Second."], lastBlockId: blockIds[0] },
    ]);
  });

  it("gives the areas in the sequence of the document, each with its last block, also if the agent made the later change first", async ({
    setupEditor,
  }) => {
    const { display, toolCall, blockIds } = await setup(setupEditor);

    toolCall("First.", blockIds[2], "C");
    display.show();
    toolCall("Second.", blockIds[0], "A");
    display.show();

    expect(display.areas()).toEqual([
      { id: 1, reasons: ["Second."], lastBlockId: blockIds[0] },
      { id: 2, reasons: ["First."], lastBlockId: blockIds[2] },
    ]);
  });

  it("has no change and no area after a reset", async ({ setupEditor }) => {
    const { display, toolCall, blockIds } = await setup(setupEditor);
    toolCall("First.", blockIds[0], "A");
    display.show();
    expect(display.hasChanges()).toBe(true);

    display.reset();

    expect(display.hasChanges()).toBe(false);
    expect(display.areas()).toEqual([]);
  });
});
