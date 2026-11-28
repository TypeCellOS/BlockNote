import {
  BlockNoteSchema,
  createBlockSpec,
  defaultBlockSpecs,
} from "@blocknote/core";
import {
  type BlockOperation,
  computeOperations,
  markdownFormat,
} from "@blocknote/xl-ai/text-lens";
import { describe, expect } from "vite-plus/test";

import { valid } from "../testUtil.js";
import {
  applyStep,
  createProposal,
  proposalDocument,
  withBatch,
} from "./proposal.js";

// The proposal with a layout block of a custom schema. Browser tests: a
// layout block needs a DOM for its frame.

/**
 * The default blocks, with a tab set: a layout block that keeps at least two
 * tabs (`min: 2`), and that does not dissolve.
 */
function tabsSchema() {
  const frame = () => {
    const dom = document.createElement("div");
    return { dom, slot: dom };
  };
  const tabs = createBlockSpec(
    {
      type: "tabs" as const,
      propSchema: {},
      content: "none",
      layoutOnly: true,
      children: { allow: ["tab"], min: 2, dissolve: false },
    },
    { renderFrame: frame },
  )();
  const tab = createBlockSpec(
    {
      type: "tab" as const,
      propSchema: {},
      content: "none",
      layoutOnly: true,
      placeable: "namedOnly",
    },
    { renderFrame: frame },
  )();
  return BlockNoteSchema.create().extend({
    blockSpecs: { ...defaultBlockSpecs, tabs, tab },
  });
}

describe("applyStep", () => {
  it("gives operations with the paragraph that the editor adds to a tab, so that a replay has the same ID", async ({
    setupEditor,
  }) => {
    // The experimental part of the step (`experimental_batchOperations`).
    const { editor } = await setupEditor({
      mountType: false,
      schema: tabsSchema(),
      trailingBlock: false,
      initialContent: [
        {
          id: "set",
          type: "tabs",
          children: [
            {
              id: "t1",
              type: "tab",
              children: [{ id: "a", type: "paragraph", content: "One" }],
            },
            {
              id: "t2",
              type: "tab",
              children: [{ id: "b", type: "paragraph", content: "Two" }],
            },
          ],
        },
      ],
    });
    const { schema } = editor;
    const origin = editor.document;
    const proposalEditor = proposalDocument(schema, createProposal(origin));
    // The markdown does not show the tabs: it is "One", then "Two". A write
    // without "One" keeps tab t1 for the minimum of the tab set, and the
    // editor fills the tab with an empty paragraph.
    const { operations } = valid(
      computeOperations(proposalEditor, {
        format: markdownFormat,
        text: "Two\n",
      }),
    );

    const kept = applyStep(proposalEditor, operations);

    const after = proposalEditor.document;
    const [t1] = after[0].children;
    expect(t1.children).toHaveLength(1);
    expect(t1.children[0].id).not.toBe("a");
    /** The proposal document after one batch with these operations. */
    function replay(batchOperations: BlockOperation[]) {
      const source = {
        type: "tool-call" as const,
        toolCallId: "c",
        reason: "",
      };
      const proposal = withBatch(createProposal(origin), {
        source,
        operations: batchOperations,
      });
      return proposalDocument(schema, proposal).document;
    }
    expect(replay(kept)).toEqual(after);
    // With the operations as they are, a replay gives the paragraph a
    // different ID.
    expect(replay(operations)).not.toEqual(after);
  });
});
