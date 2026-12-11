import type { PartialBlock } from "@blocknote/core";
import { computeOperations } from "@blocknote/xl-ai/text-lens";
import { describe, expect } from "vite-plus/test";

import type { SetupEditor } from "../../../../../tests/src/commands/browser/setupEditor.js";
import { valid } from "../../testUtil.js";
import { showProposal } from "../../testUtilDisplay.js";
import { DocumentAgentSuggestionMarks } from "./suggestionMarks.js";

// The suggestion marks of a proposal in the editor: the DOM of the
// suggestion marks of core (`createSuggestionMarkDOM`), with the agent as
// the source of each change. The rules of core and the colors of the agent
// in `style.css` style this DOM.

/**
 * The DOM of a mounted editor that shows a proposal: a new level of the
 * title, a text change, and a removed paragraph.
 */
async function rootWithChanges(setupEditor: SetupEditor): Promise<HTMLElement> {
  const initialContent: PartialBlock[] = [
    { id: "title", type: "heading", props: { level: 1 }, content: "Title" },
    { id: "text", type: "paragraph", content: "Old words." },
    { id: "removed", type: "paragraph", content: "Removed." },
  ];
  const { editor } = await setupEditor({
    mountType: "dom",
    initialContent,
    trailingBlock: false,
    extensions: [DocumentAgentSuggestionMarks()],
  });
  const document: PartialBlock[] = [
    { id: "title", type: "heading", props: { level: 2 }, content: "Title" },
    { id: "text", type: "paragraph", content: "New words." },
  ];
  showProposal(
    editor,
    valid(computeOperations(editor, { document })).operations,
  );
  return editor.domElement!;
}

describe("DocumentAgentSuggestionMarks", () => {
  it("shows each change with the DOM of core, with the agent as its source", async ({
    setupEditor,
  }) => {
    const root = await rootWithChanges(setupEditor);

    const wrappers = [
      ...root.querySelectorAll<HTMLElement>(
        "ins, del, [data-type='attributes'], [data-type='modification']",
      ),
    ];
    expect(wrappers.length).toBeGreaterThan(0);
    for (const wrapper of wrappers) {
      expect(wrapper.dataset["attributionSource"]).toBe("ai");
    }
    expect(
      root.querySelector("ins > .bn-suggestion-mark")?.textContent,
    ).toContain("New");
    expect(
      root.querySelector("del > .bn-suggestion-mark--delete")?.textContent,
    ).toContain("Old");
    // The new level of the title: a change of an attribute of the block.
    expect(
      root.querySelector("[data-type='attributes'] > .bn-suggestion-node")
        ?.textContent,
    ).toBe("Title");
  });

  it("shows a removed block with the label of core", async ({
    setupEditor,
  }) => {
    const root = await rootWithChanges(setupEditor);

    const removed = root.querySelector<HTMLElement>(
      "del > .bn-suggestion-node--delete",
    );
    expect(removed?.textContent).toBe("Removed.");
    expect(removed?.style.getPropertyValue("--deleted-label")).toBe(
      '"Deleted"',
    );
  });
});
