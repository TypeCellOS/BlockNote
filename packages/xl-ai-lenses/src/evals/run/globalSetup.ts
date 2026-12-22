/// <reference types="node" />
import { startEvalBackend } from "./backend.js";
import { languageModel } from "./models.js";
import { evalRunOf } from "./variants.js";

// The setup of an eval run. The test runner calls it in Node before the
// eval file runs in the browser, and calls the returned function after the
// run. Thus an eval run starts and stops its own backend: no person starts
// a server first.

export default async function setup(): Promise<() => Promise<void>> {
  const errors = runErrors();
  if (errors.length > 0) {
    const message = errors.join("\n");
    // The test runner does not show the message of an error of the setup.
    // eslint-disable-next-line no-console
    console.error(message);
    throw new Error(message);
  }
  return startEvalBackend();
}

/**
 * What is wrong with the run that the environment names. A run with an
 * error must not start: each of its requests would fail.
 */
function runErrors(): string[] {
  const run = evalRunOf({
    toolkits: process.env.VITE_BLOCKNOTE_EVAL_TOOLKITS,
    models: process.env.VITE_BLOCKNOTE_EVAL_MODELS,
    passes: process.env.VITE_BLOCKNOTE_EVAL_TRIALS,
  });
  if (run.error !== undefined) {
    return [run.error];
  }
  const errors = run.variants.flatMap(({ model }) => {
    const lookup = languageModel(model);
    return lookup.error === undefined ? [] : [lookup.error];
  });
  // Two variants can have the same model.
  return [...new Set(errors)];
}
