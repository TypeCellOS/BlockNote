import { BlockNoteEditor } from "@blocknote/core";
import { describe, expect } from "vite-plus/test";

import { Checks, scorePreservation } from "./scenario.js";

/** Three paragraphs with the IDs `ref1`, `ref2` and `ref3`. */
function threeParagraphs() {
  return BlockNoteEditor.create({
    initialContent: [
      { id: "ref1", type: "paragraph", content: "One" },
      { id: "ref2", type: "paragraph", content: "Two" },
      { id: "ref3", type: "paragraph", content: "Three" },
    ],
    trailingBlock: false,
  }).document;
}

describe("scorePreservation", () => {
  it("counts changed or removed blocks outside the target", () => {
    const before = threeParagraphs();
    const after = before.filter((block) => block.id !== "ref3");
    expect(scorePreservation(before, after, ["ref1"])).toEqual({
      preserved: 0.5,
      unintended: ["ref3"],
    });
    expect(scorePreservation(before, before, ["ref1"]).preserved).toBe(1);
    // A block that only moved is a change outside the target too.
    const moved = [before[0], before[2], before[1]];
    expect(
      scorePreservation(before, moved, ["ref1"]).unintended.length,
    ).toBeGreaterThan(0);
  });
});

describe("Checks", () => {
  it("passes if each requirement passes, and fails if one fails", () => {
    const checks = new Checks();
    checks.require(true, "a requirement");
    expect(checks.result()).toEqual({
      pass: true,
      preserved: 1,
      requirements: [{ pass: true, detail: "a requirement" }],
    });
    checks.require(false, "a second requirement");
    expect(checks.result().pass).toBe(false);
  });

  it("a change outside the target fails the check and lowers `preserved`", () => {
    const before = threeParagraphs();
    const after = before.filter((block) => block.id !== "ref3");
    const checks = new Checks();
    checks.preserve(before, after, ["ref1"]);
    expect(checks.result()).toEqual({
      pass: false,
      preserved: 0.5,
      requirements: [
        { pass: false, detail: "changed outside the target: ref3" },
      ],
    });
  });
});
