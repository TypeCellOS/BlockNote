import type { BlockNoteEditor, PartialBlock } from "@blocknote/core";
import { describe, expect } from "vite-plus/test";

import { addTo, checkSteps, startDocument } from "../scenario/testUtil.js";
import type { Scenario } from "../scenario/scenario.js";
import { cursorScenarios } from "./cursor.js";

// The checks of the cursor cases, with the changes that an agent could make
// in the place of a run.

type AnyEditor = BlockNoteEditor<any, any, any>;

/** The cursor case whose name starts with this text. */
function caseNamed(start: string): Scenario {
  const scenario = cursorScenarios.find(({ name }) => name.startsWith(start));
  if (scenario === undefined) {
    throw new Error(`No cursor case starts with "${start}"`);
  }
  return scenario;
}

/** True if the check of the case passes after this change of the agent. */
function passesAfter(
  scenario: Scenario,
  agent: (editor: AnyEditor) => void,
): boolean {
  return checkSteps(scenario, [{ agent }]).pass;
}

/** Adds a block before or after the block with the ID. */
function insert(
  block: PartialBlock<any, any, any>,
  placement: "before" | "after",
  id: string,
) {
  return (editor: AnyEditor) => {
    editor.insertBlocks([block], id, placement);
  };
}

const NEW_PARAGRAPH = { type: "paragraph", content: "New text." } as const;

describe("cursor cases", () => {
  it("the cursor of each case is in a block of its document, and in an empty block for a case with the tag empty-block", () => {
    for (const scenario of cursorScenarios) {
      const block = startDocument(scenario).find(
        ({ id }) => id === scenario.cursorAtEndOf,
      );
      expect(block, scenario.name).toBeDefined();
      const empty = Array.isArray(block?.content) && block.content.length === 0;
      expect(empty, scenario.name).toBe(scenario.tags.includes("empty-block"));
    }
  });

  it("passes with new text in the empty block of the cursor, or in a new block next to it", () => {
    const scenario = caseNamed(
      "Continue Writing in an empty block in the middle",
    );

    expect(passesAfter(scenario, insert(NEW_PARAGRAPH, "after", "empty"))).toBe(
      true,
    );
    expect(
      passesAfter(scenario, insert(NEW_PARAGRAPH, "before", "empty")),
    ).toBe(true);
    expect(
      passesAfter(scenario, (editor) =>
        editor.updateBlock("empty", { content: "New text." }),
      ),
    ).toBe(true);
  });

  it("fails with new text at a different place, and with new text in the block before the empty block", () => {
    const scenario = caseNamed(
      "Continue Writing in an empty block in the middle",
    );

    expect(passesAfter(scenario, insert(NEW_PARAGRAPH, "after", "b2"))).toBe(
      false,
    );
    // Also if a part of the new text is at the place of the cursor.
    expect(
      passesAfter(scenario, (editor) => {
        insert(NEW_PARAGRAPH, "after", "empty")(editor);
        insert(NEW_PARAGRAPH, "after", "b2")(editor);
      }),
    ).toBe(false);
    expect(
      passesAfter(scenario, (editor) =>
        addTo(editor, "contrast", " New text."),
      ),
    ).toBe(false);
  });

  it("Add Action Items passes only with a check list item at the end", () => {
    const scenario = caseNamed("Add Action Items");
    const task = {
      type: "checkListItem",
      content: "Read the license.",
    } as const;
    const bullet = {
      type: "bulletListItem",
      content: "Read the license.",
    } as const;

    expect(passesAfter(scenario, insert(task, "after", "empty"))).toBe(true);
    expect(passesAfter(scenario, insert(bullet, "after", "empty"))).toBe(false);
    expect(passesAfter(scenario, insert(task, "after", "b1"))).toBe(false);
  });

  it("accepts the start or the end of the document for a case with no block on one side of the cursor", () => {
    const atStart = caseNamed(
      "Continue Writing in an empty block at the start",
    );
    expect(passesAfter(atStart, insert(NEW_PARAGRAPH, "before", "empty"))).toBe(
      true,
    );
    expect(
      passesAfter(atStart, insert(NEW_PARAGRAPH, "after", "convert")),
    ).toBe(false);

    const atEnd = caseNamed("Summarize");
    expect(passesAfter(atEnd, insert(NEW_PARAGRAPH, "after", "empty"))).toBe(
      true,
    );
    expect(passesAfter(atEnd, insert(NEW_PARAGRAPH, "before", "launch"))).toBe(
      false,
    );
  });

  it("the case with the cursor in a paragraph with text passes with new text in that paragraph or after it, and fails if its text changes", () => {
    const scenario = caseNamed("Continue Writing at the end of a paragraph");

    expect(
      passesAfter(scenario, (editor) =>
        addTo(editor, "contrast", " New text."),
      ),
    ).toBe(true);
    expect(
      passesAfter(scenario, insert(NEW_PARAGRAPH, "after", "contrast")),
    ).toBe(true);
    expect(
      passesAfter(scenario, (editor) =>
        editor.updateBlock("contrast", { content: "New text." }),
      ),
    ).toBe(false);
    expect(
      passesAfter(scenario, insert(NEW_PARAGRAPH, "before", "contrast")),
    ).toBe(false);
  });
});
