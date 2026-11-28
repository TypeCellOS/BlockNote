import type { BlockNoteEditor } from "@blocknote/core";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect } from "vite-plus/test";

import type { SetupEditor } from "../../../../tests/src/commands/browser/setupEditor.js";
import { createProposal, proposalDocument } from "../proposal/index.js";
import { testDocument, textsOf } from "../testUtil.js";
import {
  appChat,
  brokenAnswer,
  textAnswer,
  titleEdit,
  transportOf,
} from "../testUtilChat.js";
import { createBaseTarget, markdownTools } from "../tools/index.js";
import type { BranchDefinition } from "./branch.js";
import { createDocumentAgentExtension } from "./documentAgentExtension.js";

// The review of the changes of the agent in an editor, with a branch for
// the tests: a copy of the document in an editor without a view.

/** What the test branch did, for the checks of a test. */
type BranchRecord = {
  calls: string[];
  /** The copy of the open review. */
  copy?: BlockNoteEditor<any, any, any>;
  /** The document at the start of the open review: the main document of the branch. */
  base?: unknown;
  /** Called when the branch shows a change. */
  onShow?: () => void;
};

/**
 * A branch for the tests. The tool calls change a copy of the document,
 * and the branch shows nothing in the editor. An accept writes the copy
 * into the editor.
 */
function testBranch(record: BranchRecord, readOnly: boolean) {
  return (editor: BlockNoteEditor<any, any, any>): BranchDefinition => {
    function copy() {
      if (record.copy === undefined) {
        throw new Error("The test branch has no open review");
      }
      return record.copy;
    }
    return {
      readOnly,
      extensions: [],
      startReview() {
        record.calls.push("startReview");
        record.base = editor.document;
        record.copy = proposalDocument(
          editor.schema,
          createProposal(editor.document),
        );
        return createBaseTarget(record.copy);
      },
      hasChanges() {
        return (
          JSON.stringify(copy().document) !== JSON.stringify(editor.document)
        );
      },
      show() {
        record.calls.push("show");
        record.onShow?.();
      },
      acceptAll() {
        record.calls.push("acceptAll");
        editor.replaceBlocks(editor.document, copy().document);
      },
      rejectAll() {
        record.calls.push("rejectAll");
      },
      endReview() {
        record.calls.push("endReview");
        record.copy = undefined;
        record.base = undefined;
      },
      mainDocument() {
        return record.base as ReturnType<BranchDefinition["mainDocument"]>;
      },
    };
  };
}

/**
 * A mounted editor with the extension of the test branch, and the chat of
 * an app whose tool calls run on the target of the extension.
 */
async function setup(
  setupEditor: SetupEditor,
  answers: ReturnType<typeof textAnswer>[],
  { readOnly = true }: { readOnly?: boolean } = {},
) {
  const record: BranchRecord = { calls: [] };
  const TestAgent = createDocumentAgentExtension(testBranch(record, readOnly));
  const { editor } = await setupEditor({
    mountType: "dom",
    initialContent: testDocument,
    trailingBlock: false,
    extensions: [TestAgent()],
  });
  const agent = editor.getExtension(TestAgent);
  if (agent === undefined) {
    throw new Error("The editor has no document agent extension");
  }
  const model = new MockLanguageModelV4({ doStream: answers });
  const chat = appChat(agent.target, transportOf(model), {
    tools: markdownTools,
  });
  /** The status and the editable state of the editor at each change of the state. */
  const states: [string, boolean][] = [];
  agent.store.subscribe(() => {
    states.push([agent.store.state.status, editor.isEditable]);
  });
  return { editor, agent, chat, model, record, states };
}

/** A model that changes the title, then answers. */
function titleChange() {
  return [titleEdit("Title", "New title"), textAnswer("Done.")];
}

describe("createDocumentAgentExtension", () => {
  it("runs the tool calls of a request on the branch: the document of the editor does not change", async ({
    setupEditor,
  }) => {
    const { editor, agent, chat, record } = await setup(
      setupEditor,
      titleChange(),
    );

    await agent.send(chat, { text: "Change the title." });

    expect(agent.store.state.status).toBe("reviewing");
    expect(textsOf(editor.document)[0]).toBe("Title");
    expect(textsOf(record.copy?.document ?? [])[0]).toBe("New title");
    // The read of the editor does not change the branch: one display.
    expect(record.calls).toEqual(["startReview", "show"]);
  });

  it("makes the editor read-only from the start of the run to the end of the review", async ({
    setupEditor,
  }) => {
    const { agent, chat, states } = await setup(setupEditor, titleChange());

    await agent.send(chat, { text: "Change the title." });
    agent.acceptAll();

    expect(states).toEqual([
      ["running", false],
      ["reviewing", false],
      ["idle", true],
    ]);
  });

  it("keeps the editable state of the app: an editor that the app made read-only stays read-only after the review", async ({
    setupEditor,
  }) => {
    const { editor, agent, chat } = await setup(setupEditor, titleChange());
    editor.isEditable = false;

    await agent.send(chat, { text: "Change the title." });
    agent.rejectAll();

    expect(editor.isEditable).toBe(false);
  });

  it("does not lock the editor for a branch that is not read-only", async ({
    setupEditor,
  }) => {
    const { agent, chat, states } = await setup(setupEditor, titleChange(), {
      readOnly: false,
    });

    await agent.send(chat, { text: "Change the title." });

    expect(states).toEqual([
      ["running", true],
      ["reviewing", true],
    ]);
  });

  it("ends the review after a run that changed nothing", async ({
    setupEditor,
  }) => {
    const { agent, chat, record, states } = await setup(setupEditor, [
      textAnswer("The document has no title to change."),
    ]);

    await agent.send(chat, { text: "Change the title." });

    expect(states).toEqual([
      ["running", false],
      ["idle", true],
    ]);
    expect(record.calls).toEqual(["startReview", "endReview"]);
  });

  it("continues the branch of the review with a request during the review", async ({
    setupEditor,
  }) => {
    const { agent, chat, record } = await setup(setupEditor, [
      ...titleChange(),
      titleEdit("New title", "Newer title"),
      textAnswer("Done."),
    ]);

    await agent.send(chat, { text: "Change the title." });
    await agent.send(chat, { text: "Change it again." });

    expect(agent.store.state.status).toBe("reviewing");
    expect(textsOf(record.copy?.document ?? [])[0]).toBe("Newer title");
    expect(record.calls).toEqual(["startReview", "show", "show"]);
  });

  it("refuses a request and a decision while a run is in progress", async ({
    setupEditor,
  }) => {
    const { agent, chat } = await setup(setupEditor, titleChange());

    const run = agent.send(chat, { text: "Change the title." });

    // `send` starts the run before its first wait.
    expect(agent.store.state.status).toBe("running");
    await expect(agent.send(chat, { text: "And more." })).rejects.toThrow(
      "A run of the agent is in progress",
    );
    expect(() => agent.acceptAll()).toThrow(
      "The changes of the agent have no review that the user can decide on",
    );
    await run;
    expect(agent.store.state.status).toBe("reviewing");
  });

  it("refuses a decision when no review is open", async ({ setupEditor }) => {
    const { agent } = await setup(setupEditor, titleChange());

    expect(() => agent.rejectAll()).toThrow(
      "The changes of the agent have no review that the user can decide on",
    );
  });

  it("accepts all: the changes of the branch go into the document, and the review ends", async ({
    setupEditor,
  }) => {
    const { editor, agent, chat, record } = await setup(
      setupEditor,
      titleChange(),
    );
    await agent.send(chat, { text: "Change the title." });

    agent.acceptAll();

    expect(textsOf(editor.document)[0]).toBe("New title");
    expect(agent.store.state.status).toBe("idle");
    expect(record.calls.slice(-2)).toEqual(["acceptAll", "endReview"]);
  });

  it("rejects all: the document does not change, and the review ends", async ({
    setupEditor,
  }) => {
    const { editor, agent, chat, record } = await setup(
      setupEditor,
      titleChange(),
    );
    await agent.send(chat, { text: "Change the title." });

    agent.rejectAll();

    expect(textsOf(editor.document)[0]).toBe("Title");
    expect(agent.store.state.status).toBe("idle");
    expect(record.calls.slice(-2)).toEqual(["rejectAll", "endReview"]);
  });

  it("ends the run when the app stops its chat", async ({ setupEditor }) => {
    const { agent, chat, model, record } = await setup(
      setupEditor,
      titleChange(),
    );
    record.onShow = () => void chat.stop();

    await agent.send(chat, { text: "Change the title." });

    // The chat sent no request after the stop.
    expect(model.doStreamCalls).toHaveLength(1);
    expect(agent.store.state.status).toBe("reviewing");
  });

  it("ends the run when a request fails: the review keeps the changes before the failure", async ({
    setupEditor,
  }) => {
    const { agent, chat, record } = await setup(setupEditor, [
      titleEdit("Title", "New title"),
      brokenAnswer("The provider failed."),
    ]);

    await agent.send(chat, { text: "Change the title." });

    expect(chat.status).toBe("error");
    expect(agent.store.state.status).toBe("reviewing");
    expect(textsOf(record.copy?.document ?? [])[0]).toBe("New title");
  });

  it("ends the run when the request throws, and gives the error to the caller", async ({
    setupEditor,
  }) => {
    const { editor, agent, chat } = await setup(setupEditor, titleChange());
    chat.sendMessage = () => Promise.reject(new Error("A fault of the app."));

    await expect(
      agent.send(chat, { text: "Change the title." }),
    ).rejects.toThrow("A fault of the app.");

    expect(agent.store.state.status).toBe("idle");
    expect(editor.isEditable).toBe(true);
  });

  it("refuses a tool call while no run is in progress", async ({
    setupEditor,
  }) => {
    const { agent } = await setup(setupEditor, titleChange());

    await expect(
      agent.target.step(() => ({ output: "read" }), "call-1"),
    ).rejects.toThrow(
      "A tool call of the agent came while no run is in progress",
    );
  });

  it("gives the main document of the branch during a review, and the document of the editor without a review", async ({
    setupEditor,
  }) => {
    const { editor, agent, chat, record } = await setup(
      setupEditor,
      titleChange(),
    );
    await agent.send(chat, { text: "Change the title." });

    expect(agent.mainDocument()).toBe(record.base);
    agent.acceptAll();
    expect(agent.mainDocument()).toEqual(editor.document);
  });
});
