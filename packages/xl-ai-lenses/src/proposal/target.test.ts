import { BlockNoteEditor } from "@blocknote/core";
import { describe, expect } from "vite-plus/test";

import { createProposal, createProposalEditor } from "./index.js";
import { operationsForTexts, testDocument, textsOf } from "../testUtil.js";
import { createProposalTarget } from "./target.js";
import type { ToolResult } from "../tools/tool.js";

// The steps of the proposal target, without an agent and without markdown.
// The tests of a run of the agent on a proposal are in
// `target.browser.test.ts`.

/**
 * A tool call that gives the blocks of the document these texts, block by
 * block. Its output is the texts of the document after the change.
 */
function setTexts(texts: string[]) {
  return (editor: BlockNoteEditor<any, any, any>): ToolResult<string[]> => ({
    change: {
      operations: operationsForTexts(editor, texts),
      reason: "A reason.",
    },
    output: (after) => textsOf(after.document),
  });
}

describe("createProposalTarget", () => {
  it("runs the steps one at a time, and gives the output of a step only after the caller kept its entry", async () => {
    const editor = BlockNoteEditor.create({
      initialContent: testDocument,
      trailingBlock: false,
    });
    const events: string[] = [];
    const target = createProposalTarget({
      editor: createProposalEditor(
        editor.schema,
        createProposal(editor.document),
      ),
      // A place that needs time to keep an entry, as a store of a server.
      onEntry: async (entry) => {
        await new Promise((resolve) => setTimeout(resolve, 10));
        if (entry.type !== "tool-call") {
          throw new Error("The target keeps only the entries of tool calls");
        }
        events.push(`kept ${entry.toolCallId}`);
      },
    });

    /** The output of a step. The event is in `events` when the output is there. */
    async function withEvent<Output>(step: Promise<Output>, event: string) {
      const output = await step;
      events.push(event);
      return output;
    }

    // Two tool calls that start at the same time. The second one changes
    // only what the first one left.
    const outputs = await Promise.all([
      withEvent(
        target.step(setTexts(["A", "First paragraph.", "C"]), "call-1"),
        "output call-1",
      ),
      withEvent(
        target.step(setTexts(["A", "B", "C"]), "call-2"),
        "output call-2",
      ),
    ]);

    expect(events).toEqual([
      "kept call-1",
      "output call-1",
      "kept call-2",
      "output call-2",
    ]);
    expect(outputs).toEqual([
      ["A", "First paragraph.", "C"],
      ["A", "B", "C"],
    ]);
  });

  it("throws the error of a step that threw at each later step: a throw is a fault", async () => {
    const editor = BlockNoteEditor.create({
      initialContent: testDocument,
      trailingBlock: false,
    });
    const target = createProposalTarget({
      editor: createProposalEditor(
        editor.schema,
        createProposal(editor.document),
      ),
      onEntry: () => undefined,
    });
    const defect = new Error("A defect in the tool.");

    const failed = target.step(() => {
      throw defect;
    }, "call-1");
    const next = target.step(setTexts(["A", "B", "C"]), "call-2");

    await expect(failed).rejects.toBe(defect);
    await expect(next).rejects.toBe(defect);
  });
});
