import type { ToolSet } from "ai";

import { type EvalToolkit, markdownEvalToolkit } from "./toolkit.js";

// A variant is one row of a report: a toolkit with a model. An eval run
// runs each case on each variant of the run, and its report has one row for
// each variant.
//
// The environment of the eval command names the toolkits, the models and
// the number of passes of a run. A run has no default for them: the command
// shows what runs, and what it costs.
//
//   VITE_BLOCKNOTE_EVAL_TOOLKITS=markdown
//   VITE_BLOCKNOTE_EVAL_MODELS=anthropic/claude-haiku-5.5@anthropic,openai/gpt-6-luna@openai
//   VITE_BLOCKNOTE_EVAL_TRIALS=1
//
// The names start with `VITE_`: the eval file runs in the browser, and the
// test runner gives the browser only the names with that start.

export type Variant = {
  toolkit: EvalToolkit<ToolSet>;
  /**
   * The model of the gateway with its upstream provider, for example
   * `anthropic/claude-haiku-5.5@anthropic` (see `models.ts`).
   */
  model: string;
};

/** The toolkits that a run can name. */
const toolkits: readonly EvalToolkit<ToolSet>[] = [markdownEvalToolkit];

/** The toolkit with this name, if there is one. */
export function toolkitNamed(name: string): EvalToolkit<ToolSet> | undefined {
  return toolkits.find((toolkit) => toolkit.name === name);
}

/** What an eval run does: each case on each variant, in each pass. */
export type EvalRun = {
  /** Each toolkit of the run with each model of the run. */
  variants: Variant[];
  /** The number of passes over all cases. */
  passes: number;
};

/**
 * The run that the environment of the eval command names. `toolkits` and
 * `models` are lists with commas, and `passes` is a number, each as the
 * text of the environment (`undefined` if the name is not set).
 *
 * A name that is not set, a name that is not the name of a toolkit, and a
 * number of passes that is not a whole number above zero are errors of the
 * person who starts the run. This function does not check the models: only
 * the backend knows the gateway and has its key (see `models.ts`).
 */
export function evalRunOf(environment: {
  toolkits: string | undefined;
  models: string | undefined;
  passes: string | undefined;
}): ({ error?: undefined } & EvalRun) | { error: string } {
  const known = toolkits.map((toolkit) => toolkit.name).join(", ");
  const names = list(environment.toolkits);
  if (names.length === 0) {
    return {
      error: `Set VITE_BLOCKNOTE_EVAL_TOOLKITS to the toolkits of the run, with commas between them. The toolkits are: ${known}.`,
    };
  }
  const models = list(environment.models);
  if (models.length === 0) {
    return {
      error:
        "Set VITE_BLOCKNOTE_EVAL_MODELS to the models of the run, each as creator/model@upstream, with commas between them. For example: anthropic/claude-haiku-5.5@anthropic.",
    };
  }
  const passes = Number(environment.passes);
  if (!Number.isInteger(passes) || passes < 1) {
    return {
      error:
        "Set VITE_BLOCKNOTE_EVAL_TRIALS to the number of passes over all cases: 1 or more.",
    };
  }
  const variants: Variant[] = [];
  for (const name of names) {
    const toolkit = toolkitNamed(name);
    if (toolkit === undefined) {
      return {
        error: `"${name}" is not a toolkit of the evals. The toolkits are: ${known}.`,
      };
    }
    for (const model of models) {
      variants.push({ toolkit, model });
    }
  }
  return { variants, passes };
}

/** The entries of a list with commas. No entries for a text that is absent or empty. */
function list(text: string | undefined): string[] {
  return (text ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "");
}
