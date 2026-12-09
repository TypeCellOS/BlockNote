import { DefaultChatTransport } from "ai";
import { afterAll, describe } from "vite-plus/test";
import { commands } from "vite-plus/test/browser";

import type { AgentMessage } from "../../testUtilChat.js";
import { suites } from "../suites/index.js";
import { checkRefusal } from "../scenario/refusal.js";
import { kindOf, type Scenario } from "../scenario/scenario.js";
import { chatUrl } from "./backendUrl.js";
import { evalEditorOptions } from "./evalChat.js";
import { limitOf } from "./toolkit.js";
import { runScenario } from "./runScenario.js";
import {
  renderSummaries,
  summarizeVariants,
  type TrialResult,
} from "./summary.js";
import { evalRunOf } from "./variants.js";

// The evals with a real model. Each case of each suite runs on each variant
// of the run (a toolkit with a model, see `variants.ts`), in an editor in
// this browser, as in an app: the tools run here, and the model is behind
// the chat route of the backend of the evals (`backend.ts`), which the run
// starts in Node with the key of the gateway (`globalSetup.ts`).
//
// This file is not a test of the browser suite: only the eval command runs
// it. From the root of the repository:
//
//   AI_GATEWAY_API_KEY=... vp run eval
//
// The environment of the command names the toolkits, the models and the
// number of passes of the run (see `variants.ts`); the command above is not
// complete without them. A run writes a folder to
// `packages/xl-ai-lenses/eval-results`, with the time of its start as its
// name: one file for each trial (JSON, the full record), and the summary of
// the trials (`summary.md`, see `summary.ts`). The run writes the file of a
// trial when the trial ends, and then the summary again. Thus a run that
// stops early keeps the results that it has.

/**
 * The folder of the results of this run. The path is from the folder
 * `tests`, where the browser tests run. The folder is not in git.
 */
const RESULTS = `../packages/xl-ai-lenses/eval-results/${localTime()}`;

/** The local time of now, as a part of a file name: 2026-11-26-14-05-33. */
function localTime(): string {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 19).replace(/[T:]/g, "-");
}

/** The time limit for one request of a case. A request that needs this long has failed. */
const REQUEST_LIMIT_MS = 120_000;

/** The run that the environment names. The setup of the run checked it. */
const run = evalRunOf({
  toolkits: import.meta.env.VITE_BLOCKNOTE_EVAL_TOOLKITS,
  models: import.meta.env.VITE_BLOCKNOTE_EVAL_MODELS,
  passes: import.meta.env.VITE_BLOCKNOTE_EVAL_TRIALS,
});
if (run.error !== undefined) {
  throw new Error(run.error);
}
const { variants, passes } = run;

describe("evals", () => {
  const results: TrialResult[] = [];

  /** Keeps the result of a trial, and writes it and the summary to the folder of the run. */
  async function record(result: TrialResult) {
    results.push(result);
    const number = String(results.length).padStart(4, "0");
    await commands.writeFile(
      `${RESULTS}/trial-${number}.json`,
      // An error is not JSON: the file gets its message.
      JSON.stringify(
        result,
        (_key, value: unknown) =>
          value instanceof Error ? value.message : value,
        2,
      ),
    );
    // Trials that end at the same time can write the summary in a different
    // order. Then for a short time the summary does not have the newest
    // trial. The write after the last trial has each trial.
    await writeSummary();
  }

  function summary(): string {
    return renderSummaries(summarizeVariants(results));
  }

  async function writeSummary() {
    await commands.writeFile(`${RESULTS}/summary.md`, `${summary()}\n`);
  }

  // Each trial number is one pass over all cases. The trials of one case
  // are thus apart in time, and the difference between two passes of one
  // variant shows the noise of the eval.
  for (let trial = 1; trial <= passes; trial += 1) {
    for (const [suite, scenarios] of Object.entries(suites)) {
      for (const scenario of scenarios) {
        const limitMs =
          REQUEST_LIMIT_MS * (1 + (scenario.followUps?.length ?? 0));
        // Trials run at the same time, up to the limit `maxConcurrency`
        // of the eval options (`tests/vite.config.browser.ts`): the test
        // runner starts concurrent groups that are next to each other
        // together. The trials start in the order of this loop, so the
        // variants of one case run at about the same time. Each trial has
        // its own editor and its own chat.
        // The title has the kind of the case, so that a run can name one
        // kind: `-t "realistic, trial"`.
        const kind = kindOf(scenario.tags);
        const kindLabel = kind === undefined ? "" : `${kind}, `;
        describe.concurrent(`${suite}: ${scenario.name} (${kindLabel}trial ${trial})`, () => {
          for (const { toolkit, model } of variants) {
            // For a case that the toolkit cannot do, the correct result is
            // a refusal: that check is in the place of the check of the
            // case.
            const limit = limitOf(toolkit, scenario);
            const asked: Scenario =
              limit === undefined
                ? scenario
                : { ...scenario, check: checkRefusal };
            // A test passes if the case ran. The result of the case is in
            // the folder of the results: a case that fails is a
            // measurement, not a defect of this file.
            it(
              `${toolkit.name}, ${model}`,
              async ({ setupEditor }) => {
                const { editor } = await setupEditor(
                  evalEditorOptions(scenario.document),
                );
                const result = await runScenario(
                  asked,
                  editor,
                  new DefaultChatTransport<AgentMessage>({
                    api: chatUrl(toolkit.name, model),
                  }),
                  toolkit.implementations,
                  AbortSignal.timeout(limitMs),
                );
                await record({
                  toolkit: toolkit.name,
                  model,
                  suite,
                  name: scenario.name,
                  kind,
                  trial,
                  limit,
                  ...result,
                });
              },
              // The run stops itself at its limit. The limit of the test
              // is higher, so that the test does not end before the run.
              limitMs + 30_000,
            );
          }
        });
      }
    }
  }

  afterAll(async () => {
    await writeSummary();
    // The person who runs the evals reads the summary in the terminal.
    // eslint-disable-next-line no-console
    console.log(`\n${summary()}\n`);
  });
});
