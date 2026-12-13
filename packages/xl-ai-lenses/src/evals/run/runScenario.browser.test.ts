import { MockLanguageModelV4 } from "ai/test";
import { describe, expect } from "vite-plus/test";

import { testDocument, textsOf } from "../../testUtil.js";
import {
  lastRequestTexts,
  markdownAgent,
  textAnswer,
  titleEdit,
  toolCallsAnswer,
} from "../../testUtilChat.js";
import {
  type CheckContext,
  Checks,
  type Scenario,
} from "../scenario/scenario.js";
import { markdownToolkitImplementation } from "../../markdown/index.js";
import { evalEditorOptions } from "./evalChat.js";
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

/** A reject of the change of the agent to the title. */
const rejectTitle = {
  decision: "reject",
  scope: "block",
  id: "title",
} as const;

/**
 * A model that changes the title and the first paragraph for request 1,
 * and answers request 2 with a text.
 */
function modelWithTwoChangesAndAnAnswer() {
  return new MockLanguageModelV4({
    doStream: [
      toolCallsAnswer(
        {
          toolName: "editText",
          input: { old: "Title", new: "A new title", reason: "" },
        },
        {
          toolName: "editText",
          input: { old: "First paragraph.", new: "First text.", reason: "" },
        },
      ),
      textAnswer("Done."),
      textAnswer("The change of the title."),
    ],
  });
}

describe("runScenario", () => {
  it("runs the request of a case, and gives the result of its check and what the agent did", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor(
      evalEditorOptions(testDocument, markdownToolkitImplementation),
    );
    const model = new MockLanguageModelV4({
      doStream: [titleEdit("Title", "A new title"), textAnswer("Done.")],
    });

    const run = await runScenario(
      titleCase,
      editor,
      measuredTransport(markdownAgent(model)),
      noStop,
    );

    expect(run.pass).toBe(true);
    // The runner gives the check the document before and after the run.
    expect(run.check).toEqual({
      pass: true,
      setup: true,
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
    const { editor } = await setupEditor(
      evalEditorOptions(testDocument, markdownToolkitImplementation),
    );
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

  it("sends the first request of a case with a cursor about the selection, as the AI menu does, and a follow-up without it", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor(
      evalEditorOptions(testDocument, markdownToolkitImplementation),
    );
    const model = new MockLanguageModelV4({
      doStream: [textAnswer("Done."), textAnswer("It has three blocks.")],
    });

    const run = await runScenario(
      {
        ...titleCase,
        cursorAtEndOf: "p1",
        followUps: [{ prompt: "How many blocks has it?" }],
      },
      editor,
      measuredTransport(markdownAgent(model)),
      noStop,
    );

    // The cursor is at the end of the text of the block.
    expect(run.requests[0].messages[0].parts[0]).toEqual({
      type: "data-selection",
      data: {
        type: "cursor",
        source: "First paragraph.",
        textBefore: "First paragraph.",
      },
    });
    expect(run.requests[1].messages[0].parts.map((part) => part.type)).toEqual([
      "text",
    ]);
  });

  it("lets a second writer change the document after the decisions before a follow-up, and the agent gets the new document", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor(
      evalEditorOptions(testDocument, markdownToolkitImplementation),
    );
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
            // No change is open after the accept: the user can edit.
            decisions: [{ decision: "accept", scope: "rest" }],
            otherWriter: (theEditor) =>
              theEditor.updateBlock("p2", { content: "A user changed this." }),
            prompt: "How many blocks has it?",
          },
        ],
      },
      editor,
      measuredTransport(markdownAgent(model)),
      noStop,
    );

    expect(textsOf(editor.document)).toEqual([
      "A new title",
      "First paragraph.",
      "A user changed this.",
    ]);
    // The change of the second writer is not a change of the request.
    expect(run.requests[1].changed).toBe(false);
    // The editor read the document for the agent again: the prompt has
    // that read.
    expect(run.requests[1].messages[0].parts.map((part) => part.type)).toEqual([
      "text",
      "data-document",
    ]);
    // The read is not a tool call of the agent.
    expect(run.requests[1].toolCalls).toEqual([]);
  });

  it("fails a case with a change of a second writer during a review: the editor is read-only then", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor(
      evalEditorOptions(testDocument, markdownToolkitImplementation),
    );
    const model = new MockLanguageModelV4({
      doStream: [titleEdit("Title", "A new title"), textAnswer("Done.")],
    });

    const run = runScenario(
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
      noStop,
    );

    await expect(run).rejects.toThrow(
      "a change of a second writer during a review",
    );
  });

  it("makes the decisions of the user before a follow-up: the request has the text of the user and the read, and no decision", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor(
      evalEditorOptions(testDocument, markdownToolkitImplementation),
    );
    const model = modelWithTwoChangesAndAnAnswer();
    let context: CheckContext | undefined;

    const run = await runScenario(
      {
        ...titleCase,
        followUps: [{ decisions: [rejectTitle], prompt: "What did I reject?" }],
        check(given) {
          context = given;
          return new Checks().result();
        },
      },
      editor,
      measuredTransport(markdownAgent(model)),
      noStop,
    );

    // The reject took the change of the title out of the document of the
    // agent. The change of the paragraph is open: that document has it.
    expect(textsOf(context?.after ?? [])).toEqual([
      "Title",
      "First text.",
      "Second paragraph.",
    ]);
    // The decision is not a change of the request.
    expect(run.requests[1].changed).toBe(false);
    // The editor read the document for the agent again: the reject changed
    // it.
    expect(lastRequestTexts(model)).toEqual([
      "What did I reject?",
      "Called the readDocument tool with the following input: {}\nResult of calling the readDocument tool:\n# Title\n\nFirst text.\n\nSecond paragraph.\n",
    ]);
    // The check gets the document after each request: request 1 left the
    // new title, and request 2 the document after the reject.
    expect(
      context?.requests.map(({ document }) => textsOf(document)[0]),
    ).toEqual(["A new title", "Title"]);
  });

  it("gives the expected failure of a tool call, and the case fails if the check fails", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor(
      evalEditorOptions(testDocument, markdownToolkitImplementation),
    );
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
    const { editor } = await setupEditor(
      evalEditorOptions(testDocument, markdownToolkitImplementation),
    );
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
      noStop,
    );

    expect(run.check.pass).toBe(true);
    expect(run.pass).toBe(false);
    // The follow-up did not run.
    expect(run.requests.map(({ outcome }) => outcome)).toEqual(["failed"]);
  });
});
