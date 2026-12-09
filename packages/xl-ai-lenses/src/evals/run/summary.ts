import { CASE_KINDS, type CaseKind, type Need } from "../scenario/scenario.js";
import type { ModelCall } from "./modelCalls.js";
import type { ScenarioRun } from "./runScenario.js";

// The results of an eval run, and their summary.
//
// A trial is one run of one case on one variant (a toolkit with a model). A
// pass is one trial of each case on each variant. An eval run is all trials
// of one command: one pass or more.
// A summary is for one variant. It has the numbers that a person reads
// first, and that a comparison of two variants needs. All numbers come from
// the trials: the result file stays the full record.
//
// Three groups of trials stay apart, because a sum of them misleads:
// - A trial that counts for the accuracy: a case that the toolkit can do,
//   and that ran to its end.
// - A trial of a limit: a case that the toolkit cannot do (see `needs` of a
//   case). The summary lists each limit, and if the agent handled it.
// - A trial that is not scored: a request did not complete (an error of
//   the provider, a time limit, an answer that was cut off), or the case
//   did not have its state before the request that it measures (see `setup`
//   of a check). It says nothing about what the case measures.
//
// More than one trial of a case is not a special case here: each trial is
// one entry of its group. A case that passes only a part of its trials is
// in `failures`, with the number of its trials that passed.

/** One trial, as the result file has it. */
export type TrialResult = ScenarioRun & {
  toolkit: string;
  /** The model of the variant, as the run names it (`creator/model@upstream`). */
  model: string;
  suite: string;
  name: string;
  /** The kind of the case, if its suite gives its cases a kind (see `kindOf`). */
  kind: CaseKind | undefined;
  /** The number of the trial of its case, from 1. */
  trial: number;
  /**
   * The need of the case that the toolkit cannot meet. With it, the correct
   * result was a refusal, and the trial does not count for the accuracy.
   * `undefined` for a case that the toolkit can do.
   */
  limit: Need | undefined;
};

/** How many trials of a group passed. */
type Passed = { passed: number; scored: number };

/** The middle value and the value that 95 % of the values are not above. */
type Spread = { median: number; p95: number };

export type Summary = {
  toolkit: string;
  /** The model of the variant, as the run names it (`creator/model@upstream`). */
  model: string;
  /**
   * The trials that count for the accuracy, with the 95 % interval of the
   * part that passed (`low` and `high`, from 0 to 1). The interval is too
   * narrow if a case has more than one trial: two trials of one case are
   * not independent.
   */
  accuracy: Passed & { low: number; high: number };
  /**
   * The same for each pass, in the order of the passes. The difference
   * between two passes shows the noise of the eval: a difference between
   * two eval runs that is not larger says nothing.
   */
  passes: Passed[];
  /**
   * The trials that are not scored: by the end of the request that did not
   * complete, and `setup` for a case that did not have its state.
   */
  notScored: {
    failed: number;
    aborted: number;
    truncated: number;
    setup: number;
  };
  /** The cases with a trial that did not have its state, each with the first requirement that failed. */
  setups: { suite: string; name: string; trials: number; detail: string }[];
  /** The trials of the accuracy that changed a block outside the target of their case. */
  damaged: number;
  suites: ({ suite: string } & Passed)[];
  /** The trials of the cases with a kind, for each kind that occurs. */
  kinds: ({ kind: CaseKind } & Passed)[];
  limits: ({ limit: string; name: string } & Passed)[];
  /** The cases of the accuracy with a trial that failed, each with the first requirement that failed. */
  failures: ({ suite: string; name: string; detail: string } & Passed)[];
  /** The time of a request, over the requests of the trials of the accuracy. */
  requestMs: Spread | undefined;
  /** The time to the first change of the document, over the requests that changed it. */
  firstChangeMs: Spread | undefined;
  /** The time in the tools of the editor for a request. */
  toolMs: Spread | undefined;
  modelCallsForARequest: number | undefined;
  toolCalls: number;
  failedToolCalls: number;
  /** The tokens of all trials: this is what the eval run cost. */
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens: number;
  /**
   * The cost of all trials in US dollars, as the gateway gives it for each
   * model call. `undefined` if a model call has no cost.
   */
  costUsd: number | undefined;
};

/** One summary for each variant of the trials, in the order of the first trial of each variant. */
export function summarizeVariants(trials: readonly TrialResult[]): Summary[] {
  return groups(trials, (trial) => `${trial.toolkit} ${trial.model}`).map(
    ([, ofVariant]) => summarize(ofVariant),
  );
}

/** The summary of the trials of one variant: one toolkit, with one model. */
export function summarize(trials: readonly TrialResult[]): Summary {
  const completed = trials.filter((trial) =>
    trial.requests.every((request) => request.outcome === "completed"),
  );
  // The outcome of each request that did not complete: at most one for a
  // trial, because a trial stops at such a request.
  const ends = trials.flatMap((trial) =>
    trial.requests.map((request) => request.outcome),
  );
  const possible = completed.filter((trial) => trial.limit === undefined);
  const scored = possible.filter((trial) => trial.check.setup);
  const withoutState = possible.filter((trial) => !trial.check.setup);
  const limits = completed.filter((trial) => trial.limit !== undefined);
  const requests = scored.flatMap((trial) => trial.requests);
  const modelCalls = trials.flatMap((trial) =>
    trial.requests.flatMap((request) => request.modelCalls),
  );
  const toolCalls = requests.flatMap((request) => request.toolCalls);
  return {
    toolkit: trials[0]?.toolkit ?? "",
    model: trials[0]?.model ?? "",
    accuracy: { ...passedOf(scored), ...interval(passedOf(scored)) },
    passes: groups(scored, (trial) => String(trial.trial))
      .sort(([a], [b]) => Number(a) - Number(b))
      .map(([, ofPass]) => passedOf(ofPass)),
    notScored: {
      failed: ends.filter((end) => end === "failed").length,
      aborted: ends.filter((end) => end === "aborted").length,
      truncated: ends.filter((end) => end === "truncated").length,
      setup: withoutState.length,
    },
    setups: groups(withoutState, (trial) => trial.name).map(
      ([name, trials]) => ({
        suite: trials[0].suite,
        name,
        trials: trials.length,
        detail: firstFailure(trials),
      }),
    ),
    damaged: scored.filter((trial) => trial.check.preserved < 1).length,
    suites: groups(scored, (trial) => trial.suite).map(([suite, trials]) => ({
      suite,
      ...passedOf(trials),
    })),
    kinds: CASE_KINDS.flatMap((kind) => {
      const ofKind = scored.filter((trial) => trial.kind === kind);
      return ofKind.length === 0 ? [] : [{ kind, ...passedOf(ofKind) }];
    }),
    limits: groups(limits, (trial) => trial.name).map(([name, trials]) => ({
      limit: trials[0].limit ?? "",
      name,
      ...passedOf(trials),
    })),
    failures: groups(scored, (trial) => trial.name)
      .filter(([, trials]) => trials.some((trial) => !trial.pass))
      .map(([name, trials]) => ({
        suite: trials[0].suite,
        name,
        detail: firstFailure(trials),
        ...passedOf(trials),
      })),
    requestMs: spread(requests.map((request) => request.durationMs)),
    firstChangeMs: spread(
      requests.flatMap((request) =>
        request.firstChangeMs === undefined ? [] : [request.firstChangeMs],
      ),
    ),
    toolMs: spread(requests.map((request) => request.toolMs)),
    modelCallsForARequest: mean(
      requests.map((request) => request.modelCalls.length),
    ),
    toolCalls: toolCalls.length,
    failedToolCalls: toolCalls.filter((call) => call.error !== undefined)
      .length,
    inputTokens: sum(modelCalls.map((call) => call.inputTokens)),
    outputTokens: sum(modelCalls.map((call) => call.outputTokens)),
    cachedInputTokens: sum(modelCalls.map((call) => call.cachedInputTokens)),
    costUsd: costOf(modelCalls),
  };
}

/** The summaries as a Markdown page: one table row for each variant, then the details of each one. */
export function renderSummaries(summaries: readonly Summary[]): string {
  return [
    "| Toolkit | Model | Accuracy | Each pass | Not scored | Damaged | Request, median and p95 | First change, median | In the tools, median | Model calls for a request | Tool calls (failed) | Tokens, input and output | Cost |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ...summaries.map(row),
    "",
    ...summaries.flatMap(details),
  ].join("\n");
}

function row(summary: Summary): string {
  const { accuracy } = summary;
  const cells = [
    summary.toolkit,
    summary.model,
    `${ratio(accuracy)} (${percent(accuracy.low)} to ${percent(accuracy.high)})`,
    summary.passes.map(ratio).join(", "),
    notScoredText(summary.notScored),
    String(summary.damaged),
    summary.requestMs === undefined
      ? "-"
      : `${seconds(summary.requestMs.median)} and ${seconds(summary.requestMs.p95)}`,
    summary.firstChangeMs === undefined
      ? "-"
      : seconds(summary.firstChangeMs.median),
    summary.toolMs === undefined ? "-" : `${summary.toolMs.median} ms`,
    summary.modelCallsForARequest?.toFixed(1) ?? "-",
    `${summary.toolCalls} (${summary.failedToolCalls})`,
    `${count(summary.inputTokens)} and ${count(summary.outputTokens)}`,
    summary.costUsd === undefined ? "?" : `$${summary.costUsd.toFixed(3)}`,
  ];
  return `| ${cells.join(" | ")} |`;
}

/** The suites, the limits and the failed cases of one variant. */
function details(summary: Summary): string[] {
  return [
    `## ${summary.toolkit}, ${summary.model}`,
    "",
    "| Suite | Passed |",
    "| --- | --- |",
    ...summary.suites.map((suite) => `| ${suite.suite} | ${ratio(suite)} |`),
    "",
    "| Kind of case | Passed |",
    "| --- | --- |",
    ...summary.kinds.map((kind) => `| ${kind.kind} | ${ratio(kind)} |`),
    "",
    "| Limit of the toolkit | Case | Handled |",
    "| --- | --- | --- |",
    ...summary.limits.map(
      (limit) => `| ${limit.limit} | ${limit.name} | ${ratio(limit)} |`,
    ),
    "",
    "| Case with a failed trial | Passed | First requirement that failed |",
    "| --- | --- | --- |",
    ...summary.failures.map(
      (failure) =>
        `| ${failure.name} | ${ratio(failure)} | ${firstLine(failure.detail)} |`,
    ),
    "",
    "| Case that did not have its state (not scored) | Trials | First requirement that failed |",
    "| --- | --- | --- |",
    ...summary.setups.map(
      (setup) =>
        `| ${setup.name} | ${setup.trials} | ${firstLine(setup.detail)} |`,
    ),
    "",
  ];
}

/** The number of the trials that are not scored, and the reasons that occur. */
function notScoredText(notScored: Summary["notScored"]): string {
  const reasons = Object.entries(notScored).filter(([, number]) => number > 0);
  if (reasons.length === 0) {
    return "0";
  }
  const total = sum(reasons.map(([, number]) => number));
  return `${total}: ${reasons.map(([reason, number]) => `${number} ${reason}`).join(", ")}`;
}

function passedOf(trials: readonly TrialResult[]): Passed {
  return {
    passed: trials.filter((trial) => trial.pass).length,
    scored: trials.length,
  };
}

/** The trials by a key, in the order of the first trial of each key. */
function groups(
  trials: readonly TrialResult[],
  key: (trial: TrialResult) => string,
): [string, TrialResult[]][] {
  const byKey = new Map<string, TrialResult[]>();
  for (const trial of trials) {
    byKey.set(key(trial), [...(byKey.get(key(trial)) ?? []), trial]);
  }
  return [...byKey];
}

/** The first requirement that failed in the first trial that failed. */
function firstFailure(trials: readonly TrialResult[]): string {
  const failed = trials.find((trial) => !trial.pass);
  const requirement = failed?.check.requirements.find((entry) => !entry.pass);
  return requirement?.detail ?? "";
}

/**
 * The 95 % interval of a part that passed (the Wilson score interval). It
 * is wide for a small number of trials: 39 of 39 gives 0.91 to 1.
 */
function interval({ passed, scored }: Passed): { low: number; high: number } {
  if (scored === 0) {
    return { low: 0, high: 1 };
  }
  const z = 1.96;
  const part = passed / scored;
  const center = part + (z * z) / (2 * scored);
  const margin =
    z * Math.sqrt((part * (1 - part)) / scored + (z * z) / (4 * scored ** 2));
  const scale = 1 + (z * z) / scored;
  return {
    low: Math.max(0, (center - margin) / scale),
    high: Math.min(1, (center + margin) / scale),
  };
}

function spread(values: number[]): Spread | undefined {
  if (values.length === 0) {
    return undefined;
  }
  const sorted = [...values].sort((a, b) => a - b);
  // The value at a part of the sorted list (the nearest rank).
  const at = (part: number) =>
    sorted[Math.min(sorted.length - 1, Math.ceil(part * sorted.length) - 1)];
  return { median: at(0.5), p95: at(0.95) };
}

function mean(values: number[]): number | undefined {
  if (values.length === 0) {
    return undefined;
  }
  return sum(values) / values.length;
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

/**
 * The sum of the costs of the model calls. `undefined` if a model call has
 * no cost: a sum without it looks like a result.
 */
function costOf(modelCalls: readonly ModelCall[]): number | undefined {
  let cost = 0;
  for (const call of modelCalls) {
    if (call.costUsd === undefined) {
      return undefined;
    }
    cost += call.costUsd;
  }
  return cost;
}

function ratio({ passed, scored }: Passed): string {
  return `${passed} of ${scored}`;
}

function percent(part: number): string {
  return `${Math.round(part * 100)}%`;
}

function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)} s`;
}

function count(value: number): string {
  return value.toLocaleString("en-US");
}

/** A requirement can have more than one line (the expected and the actual document). A table cell has one. */
function firstLine(text: string): string {
  return text.split("\n")[0];
}
