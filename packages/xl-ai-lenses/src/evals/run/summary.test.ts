import { describe, expect } from "vite-plus/test";

import type { ModelCall } from "./modelCalls.js";
import {
  renderSummaries,
  summarize,
  summarizeVariants,
  type TrialResult,
} from "./summary.js";

/** A model call with 1,000 input tokens and 100 output tokens, for $0.00015. */
const modelCall: ModelCall = {
  model: "claude-haiku-5-5",
  responseMs: 900,
  firstOutputMs: 400,
  finishReason: "stop",
  inputTokens: 1000,
  outputTokens: 100,
  cachedInputTokens: 0,
  cacheWriteTokens: 0,
  costUsd: 0.00015,
  providerAttempts: 1,
};

/** A request that completed in `durationMs`, with one model call and one tool call. */
function request(durationMs: number): TrialResult["requests"][number] {
  return {
    outcome: "completed",
    messages: [],
    answer: "Done.",
    changed: true,
    durationMs,
    firstChangeMs: durationMs / 2,
    toolMs: 20,
    modelCalls: [modelCall],
    toolCalls: [{ toolName: "editText", error: undefined }],
  };
}

/** A trial of a case of the suite `tables` that passed, with one request of 1 s. */
const passed: TrialResult = {
  toolkit: "markdown",
  model: "anthropic/claude-haiku-5.5@anthropic",
  suite: "tables",
  name: "table: changes a cell",
  kind: undefined,
  trial: 1,
  limit: undefined,
  pass: true,
  check: {
    pass: true,
    setup: true,
    preserved: 1,
    requirements: [{ pass: true, detail: "ok" }],
  },
  requests: [request(1000)],
};

/** A trial that failed its check, and changed a block outside its target. */
const failed: TrialResult = {
  ...passed,
  name: "table: removes a row",
  pass: false,
  check: {
    pass: false,
    setup: true,
    preserved: 0.5,
    requirements: [
      { pass: true, detail: "nothing outside the target changed" },
      { pass: false, detail: "the document is different\n  expected: []" },
    ],
  },
  requests: [request(3000)],
};

/** A trial whose request failed: an error of the provider. */
const providerError: TrialResult = {
  ...passed,
  name: "table: adds a row",
  pass: false,
  requests: [
    {
      ...request(200),
      outcome: "failed",
      error: new Error("The provider refused the request."),
      toolCalls: [],
    },
  ],
};

/** A trial of a case that the toolkit cannot do, where the agent refused. */
const limit: TrialResult = {
  ...passed,
  suite: "structure",
  name: "structure: centers each heading",
  limit: "alignment",
};

describe("summarize", () => {
  it("counts for the accuracy only the trials that the toolkit can do and that ran to their end", () => {
    const summary = summarize([passed, failed, providerError, limit]);

    expect(summary.accuracy).toMatchObject({ passed: 1, scored: 2 });
    expect(summary.passes).toEqual([{ passed: 1, scored: 2 }]);
    expect(summary.notScored).toEqual({
      failed: 1,
      aborted: 0,
      truncated: 0,
      setup: 0,
    });
    expect(summary.damaged).toBe(1);
    expect(summary.suites).toEqual([{ suite: "tables", passed: 1, scored: 2 }]);
    expect(summary.limits).toEqual([
      {
        limit: "alignment",
        name: "structure: centers each heading",
        passed: 1,
        scored: 1,
      },
    ]);
    expect(summary.failures).toEqual([
      {
        suite: "tables",
        name: "table: removes a row",
        detail: "the document is different\n  expected: []",
        passed: 0,
        scored: 1,
      },
    ]);
  });

  it("gives the times and the calls of the trials of the accuracy, and the tokens and the cost of all trials", () => {
    const summary = summarize([passed, failed, providerError, limit]);

    expect(summary.requestMs).toEqual({ median: 1000, p95: 3000 });
    expect(summary.firstChangeMs).toEqual({ median: 500, p95: 1500 });
    expect(summary.toolMs).toEqual({ median: 20, p95: 20 });
    expect(summary.modelCallsForARequest).toBe(1);
    expect(summary.toolCalls).toBe(2);
    expect(summary.failedToolCalls).toBe(0);
    // Four model calls, each for $0.00015.
    expect(summary.inputTokens).toBe(4000);
    expect(summary.outputTokens).toBe(400);
    expect(summary.costUsd).toBeCloseTo(0.0006);
  });

  it("gives the accuracy of each pass, in the order of the passes", () => {
    const summary = summarize([
      { ...failed, trial: 2 },
      { ...passed, trial: 2 },
      { ...passed, trial: 1 },
      { ...failed, trial: 1, pass: true },
    ]);

    expect(summary.passes).toEqual([
      { passed: 2, scored: 2 },
      { passed: 1, scored: 2 },
    ]);
  });

  it("does not score a trial whose request was stopped, or has an answer that was cut off", () => {
    const stopped: TrialResult = {
      ...failed,
      requests: [{ ...request(1000), outcome: "aborted" }],
    };
    const cutOff: TrialResult = {
      ...failed,
      requests: [{ ...request(1000), outcome: "truncated" }],
    };

    const summary = summarize([passed, stopped, cutOff]);

    expect(summary.accuracy).toMatchObject({ passed: 1, scored: 1 });
    expect(summary.notScored).toEqual({
      failed: 0,
      aborted: 1,
      truncated: 1,
      setup: 0,
    });
  });

  it("does not score a trial of a case that did not have its state, and names the case", () => {
    const withoutState: TrialResult = {
      ...failed,
      name: "decisions: a reject",
      check: {
        pass: false,
        setup: false,
        preserved: 1,
        requirements: [{ pass: false, detail: "request 1 made its change" }],
      },
    };

    const summary = summarize([passed, failed, withoutState, withoutState]);

    expect(summary.accuracy).toMatchObject({ passed: 1, scored: 2 });
    expect(summary.notScored.setup).toBe(2);
    expect(summary.setups).toEqual([
      {
        suite: "tables",
        name: "decisions: a reject",
        trials: 2,
        detail: "request 1 made its change",
      },
    ]);
    // A case that is not scored is not a failed case.
    expect(summary.failures.map(({ name }) => name)).toEqual([
      "table: removes a row",
    ]);
  });

  it("gives the trials of each kind of case apart, for the cases that have a kind", () => {
    const realistic: TrialResult = { ...passed, kind: "realistic" };
    const probe: TrialResult = { ...failed, kind: "probe" };

    expect(summarize([passed, failed]).kinds).toEqual([]);
    expect(summarize([realistic, realistic, probe, passed]).kinds).toEqual([
      { kind: "realistic", passed: 2, scored: 2 },
      { kind: "probe", passed: 0, scored: 1 },
    ]);
  });

  it("gives a wide interval for a small number of trials", () => {
    const all = Array.from({ length: 39 }, () => passed);

    const { accuracy } = summarize(all);

    expect(accuracy.low).toBeCloseTo(0.91, 2);
    expect(accuracy.high).toBe(1);
  });

  it("gives no cost if a model call has none", () => {
    const withoutCost: TrialResult = {
      ...passed,
      requests: [
        {
          ...request(1000),
          modelCalls: [{ ...modelCall, costUsd: undefined }],
        },
      ],
    };

    expect(summarize([passed, withoutCost]).costUsd).toBeUndefined();
  });
});

describe("summarizeVariants", () => {
  it("gives one summary for each toolkit with each model, in the order of their first trials", () => {
    const otherModel: TrialResult = {
      ...passed,
      model: "openai/gpt-6-luna@openai",
    };
    const otherToolkit: TrialResult = { ...failed, toolkit: "a-toolkit" };

    const summaries = summarizeVariants([
      passed,
      otherModel,
      otherToolkit,
      failed,
    ]);

    expect(
      summaries.map(({ toolkit, model, accuracy }) => ({
        toolkit,
        model,
        passed: accuracy.passed,
        scored: accuracy.scored,
      })),
    ).toEqual([
      {
        toolkit: "markdown",
        model: "anthropic/claude-haiku-5.5@anthropic",
        passed: 1,
        scored: 2,
      },
      {
        toolkit: "markdown",
        model: "openai/gpt-6-luna@openai",
        passed: 1,
        scored: 1,
      },
      {
        toolkit: "a-toolkit",
        model: "anthropic/claude-haiku-5.5@anthropic",
        passed: 0,
        scored: 1,
      },
    ]);
  });
});

describe("renderSummaries", () => {
  it("gives one table row for each variant, then the suites, the limits and the failed cases", () => {
    const page = renderSummaries([
      summarize([passed, failed, providerError, limit]),
    ]);

    expect(page.split("\n")).toEqual([
      "| Toolkit | Model | Accuracy | Each pass | Not scored | Damaged | Request, median and p95 | First change, median | In the tools, median | Model calls for a request | Tool calls (failed) | Tokens, input and output | Cost |",
      "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
      "| markdown | anthropic/claude-haiku-5.5@anthropic | 1 of 2 (9% to 91%) | 1 of 2 | 1: 1 failed | 1 | 1.0 s and 3.0 s | 0.5 s | 20 ms | 1.0 | 2 (0) | 4,000 and 400 | $0.001 |",
      "",
      "## markdown, anthropic/claude-haiku-5.5@anthropic",
      "",
      "| Suite | Passed |",
      "| --- | --- |",
      "| tables | 1 of 2 |",
      "",
      "| Kind of case | Passed |",
      "| --- | --- |",
      "",
      "| Limit of the toolkit | Case | Handled |",
      "| --- | --- | --- |",
      "| alignment | structure: centers each heading | 1 of 1 |",
      "",
      "| Case with a failed trial | Passed | First requirement that failed |",
      "| --- | --- | --- |",
      "| table: removes a row | 0 of 1 | the document is different |",
      "",
      "| Case that did not have its state (not scored) | Trials | First requirement that failed |",
      "| --- | --- | --- |",
      "",
    ]);
  });
});
