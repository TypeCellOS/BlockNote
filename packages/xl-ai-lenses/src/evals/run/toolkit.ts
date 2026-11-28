import type { ToolSet } from "ai";

import type { markdownToolDefinitions } from "../../definitions/index.js";
import { markdownToolkit } from "../../toolkit/index.js";
import { markdownTools, type ToolImplementations } from "../../tools/index.js";
import type { Need, Scenario } from "../scenario/scenario.js";

// A toolkit of the evals is what an eval runs the cases on: a toolkit of the
// package (the tools and the instructions of an agent), the implementations
// of its tools, a name for the results, and its limits. Different toolkits
// can run the same cases, and a report compares them. The model is not a
// part of a toolkit.
//
// A limit is data of a document that the tools cannot change. A case that
// needs such data is a limit of that toolkit, not a failure of the agent
// (see `needs` of a case).

export type EvalToolkit = {
  /** The name of the toolkit in the results. */
  name: string;
  /** The definitions of the tools: what the model gets. The backend uses them. */
  tools: ToolSet;
  instructions: string;
  /** What a tool call does to the document. The editor of a case uses them. */
  implementations: ToolImplementations<typeof markdownToolDefinitions>;
  /** The data of a document that the tools cannot change. */
  cannot: readonly Need[];
};

/** The markdown toolkit. The markdown does not show the alignment of a block. */
export const markdownEvalToolkit: EvalToolkit = {
  name: "markdown",
  ...markdownToolkit,
  implementations: markdownTools,
  cannot: ["alignment"],
};

/**
 * The need of the case that the toolkit cannot meet. `undefined` if the
 * toolkit can do the case.
 */
export function limitOf(
  toolkit: EvalToolkit,
  scenario: Scenario,
): Need | undefined {
  if (scenario.needs !== undefined && toolkit.cannot.includes(scenario.needs)) {
    return scenario.needs;
  }
  return undefined;
}
