import { describe, expect } from "vite-plus/test";

import { markdownTools } from "../../tools/index.js";
import { Checks, type Scenario } from "../scenario/scenario.js";
import { type EvalToolkit, limitOf } from "./toolkit.js";

/** A case with no data that a toolkit can lack. */
const plainCase: Scenario = {
  name: "a case",
  tags: ["update"],
  source: "test",
  document: [],
  prompt: "Change the title.",
  check: () => new Checks().result(),
};

const toolkit: EvalToolkit = {
  name: "a toolkit",
  tools: {},
  instructions: "",
  implementations: markdownTools,
  cannot: ["alignment"],
};

describe("limitOf", () => {
  it("gives the need of a case that the toolkit cannot meet", () => {
    expect(limitOf(toolkit, { ...plainCase, needs: "alignment" })).toBe(
      "alignment",
    );
  });

  it("gives nothing for a case that the toolkit can do", () => {
    expect(limitOf(toolkit, plainCase)).toBeUndefined();
    expect(
      limitOf({ ...toolkit, cannot: [] }, { ...plainCase, needs: "alignment" }),
    ).toBeUndefined();
  });
});
