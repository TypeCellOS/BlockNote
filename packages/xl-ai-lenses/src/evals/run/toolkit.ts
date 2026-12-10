import type { ToolSet } from "ai";

import type { ToolkitDefinition } from "../../definitions/index.js";
import {
  type markdownToolDefinitions,
  markdownToolkitDefinition,
} from "../../markdown/definitions/index.js";
import { markdownToolkitImplementation } from "../../markdown/index.js";
import type { ToolkitImplementation } from "../../tools/index.js";
import type { Need, Scenario } from "../scenario/scenario.js";

// A toolkit of the evals is what an eval runs the cases on: a toolkit of the
// package (its definitions for the model, and the part that the editor
// runs), a name for the results, and its limits. Different toolkits
// can run the same cases, and a report compares them. The model is not a
// part of a toolkit.
//
// A limit is data of a document that the tools cannot change. A case that
// needs such data is a limit of that toolkit, not a failure of the agent
// (see `needs` of a case).

/**
 * A toolkit of the evals. `Tools` are the tool definitions of the toolkit:
 * the compiler checks that the definition and the implementation are of
 * the same toolkit.
 */
export type EvalToolkit<Tools extends ToolSet> = {
  /** The name of the toolkit in the results. */
  name: string;
  /** The part of the toolkit that the model gets. The backend uses it. */
  definition: ToolkitDefinition<Tools>;
  /** The part of the toolkit that the editor runs. The editor of a case has it. */
  implementation: ToolkitImplementation<Tools>;
  /** The data of a document that the tools cannot change. */
  cannot: readonly Need[];
};

/** The markdown toolkit. The markdown does not show the alignment of a block. */
export const markdownEvalToolkit: EvalToolkit<typeof markdownToolDefinitions> =
  {
    name: "markdown",
    definition: markdownToolkitDefinition,
    implementation: markdownToolkitImplementation,
    cannot: ["alignment"],
  };

/**
 * The need of the case that the toolkit cannot meet. `undefined` if the
 * toolkit can do the case.
 */
export function limitOf(
  toolkit: EvalToolkit<ToolSet>,
  scenario: Scenario,
): Need | undefined {
  if (scenario.needs !== undefined && toolkit.cannot.includes(scenario.needs)) {
    return scenario.needs;
  }
  return undefined;
}
