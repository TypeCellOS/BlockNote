import { describe, expect } from "vite-plus/test";

import { evalRunOf } from "./variants.js";

/** The environment of a run with the markdown toolkit, one model and one pass. */
const environment = {
  toolkits: "markdown",
  models: "anthropic/claude-haiku-5.5@anthropic",
  passes: "1",
};

/** The variants of the run as names, with its number of passes; or the error. */
function run(names: Partial<Record<keyof typeof environment, string>>) {
  const result = evalRunOf({ ...environment, ...names });
  if (result.error !== undefined) {
    return result.error;
  }
  return {
    variants: result.variants.map(
      ({ toolkit, model }) => `${toolkit.name} ${model}`,
    ),
    passes: result.passes,
  };
}

describe("evalRunOf", () => {
  it("gives the toolkit with each model, in the order of the list, and the number of passes", () => {
    expect(
      run({
        toolkits: " markdown ",
        models: "openai/gpt-6-luna@openai,openai/gpt-oss-120b@groq",
        passes: "3",
      }),
    ).toEqual({
      variants: [
        "markdown openai/gpt-6-luna@openai",
        "markdown openai/gpt-oss-120b@groq",
      ],
      passes: 3,
    });
  });

  it("has no default: a name that is not set is an error", () => {
    const unset = { toolkits: undefined, models: undefined, passes: undefined };

    expect(evalRunOf({ ...environment, toolkits: unset.toolkits })).toEqual({
      error: expect.stringContaining("Set VITE_BLOCKNOTE_EVAL_TOOLKITS"),
    });
    expect(evalRunOf({ ...environment, models: unset.models })).toEqual({
      error: expect.stringContaining("Set VITE_BLOCKNOTE_EVAL_MODELS"),
    });
    expect(evalRunOf({ ...environment, passes: unset.passes })).toEqual({
      error: expect.stringContaining("Set VITE_BLOCKNOTE_EVAL_TRIALS"),
    });
    expect(run({ toolkits: " , " })).toContain("VITE_BLOCKNOTE_EVAL_TOOLKITS");
  });

  it("gives an error for a name that is not a toolkit", () => {
    expect(run({ toolkits: "markdown,html" })).toContain(
      '"html" is not a toolkit of the evals. The toolkits are: markdown.',
    );
  });

  it("gives an error for a number of passes that is not a whole number above zero", () => {
    for (const passes of ["0", "1.5", "many", ""]) {
      expect(run({ passes })).toContain("VITE_BLOCKNOTE_EVAL_TRIALS");
    }
  });
});
