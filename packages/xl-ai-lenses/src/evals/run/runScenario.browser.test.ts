import { MockLanguageModelV4 } from "ai/test";
import { describe, expect } from "vite-plus/test";

import { testDocument, textsOf } from "../../testUtil.js";
import { markdownAgent, textAnswer, titleEdit } from "../../testUtilChat.js";
import { Checks, type Scenario } from "../scenario/scenario.js";
import { markdownTools } from "../../tools/index.js";
import { runScenario } from "./runScenario.js";
import { measuredTransport, noStop } from "./testUtil.js";

// A run of one case, with the mock model in the place of a real model.
//
// Browser tests: the markdown conversions of BlockNote need a DOM.

/**
 * A case on the test document that asks for the title "A new title". As a
 * case of a suite, its check also requires that no other block changed.
 */
const titleCase: Scenario = {
  name: "gives the document a new title",
  tags: ["update"],
  source: "test",
  document: testDocument,
  prompt: "Give it the title A new title.",
  check({ before, after }) {
    const checks = new Checks();
    checks.preserve(before, after, ["title"]);
    checks.require(
      textsOf(after)[0] === "A new title",
      "the title is A new title",
    );
    return checks.result();
  },
};

describe("runScenario", () => {
  it("runs the request of a case, and gives the result of its check and what the agent did", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: false,
      initialContent: testDocument,
      trailingBlock: false,
    });
    const model = new MockLanguageModelV4({
      doStream: [titleEdit("Title", "A new title"), textAnswer("Done.")],
    });

    const run = await runScenario(
      titleCase,
      editor,
      measuredTransport(markdownAgent(model)),
      markdownTools,
      noStop,
    );

    expect(run.pass).toBe(true);
    // The runner gives the check the document before and after the run.
    expect(run.check).toEqual({
      pass: true,
      preserved: 1,
      requirements: [
        { pass: true, detail: "nothing outside the target changed" },
        { pass: true, detail: "the title is A new title" },
      ],
    });
    expect(run.requests).toHaveLength(1);
    expect(run.requests[0]).toMatchObject({
      outcome: "completed",
      answer: "Done.",
      changed: true,
      // The read that the editor made for the agent is not a tool call of
      // the agent.
      toolCalls: [{ toolName: "editText", error: undefined }],
    });
    expect(run.requests[0].modelCalls).toHaveLength(2);
  });

  it("sends each follow-up in the same chat, and a question changes nothing", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: false,
      initialContent: testDocument,
      trailingBlock: false,
    });
    const model = new MockLanguageModelV4({
      doStream: [
        titleEdit("Title", "A new title"),
        textAnswer("Done."),
        textAnswer("It has three blocks."),
      ],
    });

    const run = await runScenario(
      { ...titleCase, followUps: [{ prompt: "How many blocks has it?" }] },
      editor,
      measuredTransport(markdownAgent(model)),
      markdownTools,
      noStop,
    );

    expect(run.pass).toBe(true);
    expect(
      run.requests.map(({ answer, changed, toolCalls }) => ({
        answer,
        changed,
        toolCalls: toolCalls.length,
      })),
    ).toEqual([
      { answer: "Done.", changed: true, toolCalls: 1 },
      { answer: "It has three blocks.", changed: false, toolCalls: 0 },
    ]);
  });

  it("lets a second writer change the document before a follow-up, and the agent gets the new document", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: false,
      initialContent: testDocument,
      trailingBlock: false,
    });
    const model = new MockLanguageModelV4({
      doStream: [
        titleEdit("Title", "A new title"),
        textAnswer("Done."),
        textAnswer("It has three blocks."),
      ],
    });

    const run = await runScenario(
      {
        ...titleCase,
        followUps: [
          {
            otherWriter: (theEditor) =>
              theEditor.updateBlock("p2", { content: "A user changed this." }),
            prompt: "How many blocks has it?",
          },
        ],
      },
      editor,
      measuredTransport(markdownAgent(model)),
      markdownTools,
      noStop,
    );

    expect(textsOf(editor.document)[2]).toBe("A user changed this.");
    // The change of the second writer is not a change of the request.
    expect(run.requests[1].changed).toBe(false);
    // The editor read the document for the agent again: the message of the
    // agent starts with that read.
    expect(run.requests[1].messages[1].parts[0]).toMatchObject({
      type: "tool-readDocument",
      toolMetadata: { blocknote: { calledBy: "editor" } },
    });
    // The read is not a tool call of the agent.
    expect(run.requests[1].toolCalls).toEqual([]);
  });

  it("gives the expected failure of a tool call, and the case fails if the check fails", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: false,
      initialContent: testDocument,
      trailingBlock: false,
    });
    // The agent names a text that the document does not have, and stops.
    const model = new MockLanguageModelV4({
      doStream: [
        titleEdit("A title that is not there", "A new title"),
        textAnswer("I cannot find the title."),
      ],
    });

    const run = await runScenario(
      titleCase,
      editor,
      measuredTransport(markdownAgent(model)),
      markdownTools,
      noStop,
    );

    expect(run.pass).toBe(false);
    expect(run.requests[0]).toMatchObject({
      outcome: "completed",
      changed: false,
      toolCalls: [{ toolName: "editText", error: "not-found" }],
    });
  });

  it("stops at a request that does not complete, and the case fails", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: false,
      initialContent: testDocument,
      trailingBlock: false,
    });
    const model = new MockLanguageModelV4({
      doStream: async () => {
        throw new Error("The provider refused the request.");
      },
    });
    // The check passes for each document: the case fails only because the
    // request failed.
    const lenient: Scenario = {
      ...titleCase,
      followUps: [{ prompt: "How many blocks has it?" }],
      check: () => new Checks().result(),
    };

    const run = await runScenario(
      lenient,
      editor,
      measuredTransport(markdownAgent(model)),
      markdownTools,
      noStop,
    );

    expect(run.check.pass).toBe(true);
    expect(run.pass).toBe(false);
    // The follow-up did not run.
    expect(run.requests.map(({ outcome }) => outcome)).toEqual(["failed"]);
  });
});
