import { describe, expect } from "vite-plus/test";

import { renderCollection } from "./collection.js";
import { goals, suites } from "./suites/index.js";
import { checkCase, startDocument } from "./scenario/testUtil.js";

describe("the collection of eval cases", () => {
  it("each case has a name that occurs one time, tags and a source", () => {
    const all = Object.values(suites).flat();
    const names = all.map((scenario) => scenario.name);
    expect(new Set(names).size).toBe(names.length);
    for (const scenario of all) {
      expect(scenario.tags.length, scenario.name).toBeGreaterThan(0);
      expect(scenario.source, scenario.name).not.toBe("");
    }
  });

  // A case must ask for a change. If its check passes on the document of
  // its start, an agent that does nothing passes the case.
  it("each case fails on its document without a change", () => {
    for (const scenario of Object.values(suites).flat()) {
      const result = checkCase(scenario, startDocument(scenario));
      expect(result.pass, scenario.name).toBe(false);
      expect(result.preserved, scenario.name).toBe(1);
    }
  });

  // `CASES.md` is in git: a change to the collection shows in a review. If
  // this test fails, make the page again with `-u`.
  it("CASES.md shows the collection as it is", async () => {
    await expect(`${renderCollection(suites, goals)}\n`).toMatchFileSnapshot(
      "./CASES.md",
    );
  });
});
