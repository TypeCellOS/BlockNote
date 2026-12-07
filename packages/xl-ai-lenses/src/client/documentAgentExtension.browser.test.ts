import { Chat } from "@ai-sdk/react";
import type { Block, BlockNoteEditor } from "@blocknote/core";
import {
  createAgentUIStreamResponse,
  DefaultChatTransport,
  isToolUIPart,
  lastAssistantMessageIsCompleteWithToolCalls,
  type UIMessage,
} from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect } from "vite-plus/test";

import type { SetupEditor } from "../../../../tests/src/commands/browser/setupEditor.js";
import {
  markdownToolImplementations,
  markdownToolkitImplementation,
} from "../markdown/index.js";
import { createProposal, createProposalEditor } from "../proposal/index.js";
import {
  createBaseTarget,
  operationsForTexts,
  selectText,
  testDocument,
  textsOf,
} from "../testUtil.js";
import {
  type AgentMessage,
  appChat,
  brokenAnswer,
  brokenToolCallAnswer,
  cutOffAnswer,
  failedAnswer,
  lastRequestTexts,
  markdownAgent,
  textAnswer,
  titleEdit,
  toolCallsAnswer,
  toolResultTexts,
  transportOf,
  unfinishedToolCallAnswer,
} from "../testUtilChat.js";
import type { ToolTarget } from "../tools/index.js";
import type { BranchDefinition, ReviewArea } from "./branch.js";
import {
  createDocumentAgentExtension,
  type DocumentAgentOptions,
  type DocumentAgentState,
} from "./documentAgentExtension.js";
import type { AgentSelection } from "./selection.js";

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
  /**
   * What the branch kept from an earlier session of the editor, for the
   * document of the editor: the blocks of its copy, or `changed` if the
   * document is not the one that it expects.
   */
  kept?: (
    editor: BlockNoteEditor<any, any, any>,
  ) => Block<any, any, any>[] | "changed";
  /** The selection that the branch gives, in the place of the selection of the editor. */
  selected?: AgentSelection;
  /** Each tool call waits for this promise. */
  hold?: Promise<void>;
  /** True while a tool call waits for `hold`. */
  waiting?: boolean;
};

/**
 * A branch for the tests. The tool calls change a copy of the document,
 * and the branch shows nothing in the editor. Each block that the copy
 * changes is one area. An accept writes the copy into the editor.
 */
function testBranch(record: BranchRecord, readOnly: boolean) {
  return (editor: BlockNoteEditor<any, any, any>): BranchDefinition => {
    function copy() {
      if (record.copy === undefined) {
        throw new Error("The test branch has no open review");
      }
      return record.copy;
    }
    /** The IDs of the changed blocks. The area of a block is its index plus one. */
    function changedBlocks(): string[] {
      return copy()
        .document.filter(
          (block) =>
            JSON.stringify(block) !== JSON.stringify(editor.getBlock(block.id)),
        )
        .map((block) => block.id);
    }
    /** The target of the copy of the open review. */
    let copyTarget: ToolTarget | undefined;
    /** Starts a review on a copy with the blocks. */
    function reviewOn(blocks: Block<any, any, any>[]) {
      record.base = editor.document;
      record.copy = createProposalEditor(editor.schema, createProposal(blocks));
      copyTarget = createBaseTarget(record.copy);
    }
    function blockOfArea(area: number): string {
      const id = changedBlocks()[area - 1];
      if (id === undefined) {
        throw new Error(`The test branch has no area ${area}`);
      }
      return id;
    }
    return {
      readOnly,
      extensions: [],
      target: {
        async step(run, toolCallId) {
          record.waiting = true;
          await record.hold;
          record.waiting = false;
          if (copyTarget === undefined) {
            throw new Error("The test branch has no open review");
          }
          return copyTarget.step(run, toolCallId);
        },
      },
      startReview() {
        record.calls.push("startReview");
        reviewOn(editor.document);
      },
      resumeReview() {
        const kept = record.kept?.(editor);
        if (kept === undefined) {
          return false;
        }
        if (kept === "changed") {
          throw new Error("The test branch: the document changed.");
        }
        record.calls.push("resumeReview");
        reviewOn(kept);
        return true;
      },
      selection() {
        record.calls.push("selection");
        if (record.selected !== undefined) {
          return record.selected;
        }
        const selected = editor.getSelection();
        if (selected === undefined) {
          const { block } = editor.getTextCursorPosition();
          return {
            type: "cursor",
            block: { ...block, children: [] },
            textBefore: "",
          };
        }
        return {
          type: "text",
          text: editor.getSelectedText(),
          blocks: selected.blocks.map((block) => ({ ...block, children: [] })),
        };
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
      areas() {
        return changedBlocks().map((id, index) => ({
          id: index + 1,
          reasons: [`Changes ${id}.`],
          lastBlockId: id,
        }));
      },
      accept(area) {
        record.calls.push(`accept ${area}`);
        const id = blockOfArea(area);
        editor.updateBlock(id, copy().getBlock(id) ?? {});
      },
      reject(area) {
        record.calls.push(`reject ${area}`);
        const id = blockOfArea(area);
        copy().updateBlock(id, editor.getBlock(id) ?? {});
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
        copyTarget = undefined;
        record.base = undefined;
      },
      mainDocument() {
        return (record.base ?? editor.document) as ReturnType<
          BranchDefinition["mainDocument"]
        >;
      },
      onDocumentChange: () => () => {},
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
  {
    readOnly = true,
    kept,
    acceptAtOnce,
  }: {
    readOnly?: boolean;
    kept?: BranchRecord["kept"];
    acceptAtOnce?: boolean;
  } = {},
) {
  const record: BranchRecord = { calls: [], kept };
  const TestAgent = createDocumentAgentExtension<DocumentAgentOptions>(
    testBranch(record, readOnly),
  );
  const { editor } = await setupEditor({
    mountType: "dom",
    initialContent: testDocument,
    trailingBlock: false,
    extensions: [
      TestAgent({ acceptAtOnce, toolkit: markdownToolkitImplementation }),
    ],
  });
  const agent = editor.getExtension(TestAgent);
  if (agent === undefined) {
    throw new Error("The editor has no document agent extension");
  }
  const model = new MockLanguageModelV4({ doStream: answers });
  const chat = appChat(agent.target, transportOf(model), {
    tools: markdownToolImplementations,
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

/** A model that changes the title and the second paragraph: two areas. */
function twoChanges() {
  return [
    titleEdit("Title", "New title"),
    titleEdit("Second paragraph.", "Second text."),
    textAnswer("Done."),
  ];
}

describe("createDocumentAgentExtension", () => {
  it("runs each tool call of a chat with `runToolCall`, as in the `onToolCall` of an app: the change goes into the branch", async ({
    setupEditor,
  }) => {
    const { editor, agent, record } = await setup(setupEditor, []);
    const model = new MockLanguageModelV4({ doStream: titleChange() });
    const chat: Chat<AgentMessage> = new Chat<AgentMessage>({
      transport: transportOf(model),
      sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,
      onToolCall: async ({ toolCall }) => {
        await agent.runToolCall(chat, toolCall);
      },
    });

    await agent.send(chat, { text: "Change the title." });

    expect(textsOf(record.copy?.document ?? [])[0]).toBe("New title");
    expect(textsOf(editor.document)[0]).toBe("Title");
    // A tool of the app is not a tool of the toolkit: the app runs it.
    expect(
      await agent.runToolCall(chat, {
        toolName: "toolOfTheApp",
        input: {},
        toolCallId: "call-of-the-app",
      }),
    ).toBe(false);
  });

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

  it("makes the editor read-only from the first change of the agent to the end of the review", async ({
    setupEditor,
  }) => {
    const { editor, agent, chat, record, states } = await setup(
      setupEditor,
      titleChange(),
    );
    const editable: boolean[] = [];
    record.onShow = () => editable.push(editor.isEditable);

    await agent.send(chat, { text: "Change the title." });
    agent.acceptAll();

    // The read of the request made no review: the first state is the area
    // of the first change.
    expect(editable).toEqual([false]);
    expect(states).toEqual([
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

    expect(states).toEqual([["reviewing", true]]);
  });

  it("opens no review for a run that changes nothing: no call of the branch, and no lock", async ({
    setupEditor,
  }) => {
    const { editor, agent, chat, record, states } = await setup(setupEditor, [
      toolCallsAnswer({ toolName: "readDocument", input: {} }),
      textAnswer("The document has no title to change."),
    ]);

    await agent.send(chat, { text: "Change the title." });

    // The read of the request and the read of the agent are on the
    // document of the editor.
    expect(states).toEqual([]);
    expect(record.calls).toEqual([]);
    expect(editor.isEditable).toBe(true);
  });

  it("opens the review at the first change of a request that the app sends with the chat itself", async ({
    setupEditor,
  }) => {
    const { agent, chat, record } = await setup(setupEditor, [
      // Without the read of `send`, the agent reads the document itself.
      toolCallsAnswer({ toolName: "readDocument", input: {} }),
      ...titleChange(),
    ]);

    // For example the Retry of a chat window: `chat.regenerate()`.
    await chat.sendMessage({ text: "Change the title." });

    expect(agent.store.state.status).toBe("reviewing");
    expect(textsOf(record.copy?.document ?? [])[0]).toBe("New title");
    expect(record.calls).toEqual(["startReview", "show"]);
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

  it("accepts all changes while the agent works: the review ends, and the next change of the agent opens a new review", async ({
    setupEditor,
  }) => {
    const { editor, agent, chat, record } = await setup(
      setupEditor,
      twoChanges(),
    );
    const results: unknown[] = [];
    record.onShow = () => {
      record.onShow = undefined;
      // A click on "Accept all" after the first change of the run.
      queueMicrotask(() => results.push(agent.acceptAll()));
    };

    await agent.send(chat, { text: "Change two blocks." });

    expect(results).toEqual([{}]);
    expect(textsOf(editor.document)[0]).toBe("New title");
    expect(reviewAreas(agent.store.state)).toEqual([
      { id: 1, reasons: ["Changes p2."], lastBlockId: "p2" },
    ]);
    expect(record.calls).toEqual([
      "startReview",
      "show",
      "acceptAll",
      "endReview",
      "startReview",
      "show",
    ]);
  });

  it("gives outdated for a decision on all changes when no review is open", async ({
    setupEditor,
  }) => {
    const { agent, record } = await setup(setupEditor, titleChange());

    // For example a second click on "Accept all" after the review ended.
    expect(agent.acceptAll()).toEqual({ error: "outdated" });
    expect(agent.rejectAll()).toEqual({ error: "outdated" });
    expect(record.calls).toEqual([]);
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

  it("gives the areas of the changes in the state after each change of the agent", async ({
    setupEditor,
  }) => {
    const { agent, chat, record } = await setup(setupEditor, twoChanges());
    const during: unknown[] = [];
    record.onShow = () => {
      // The extension publishes the state after the display.
      queueMicrotask(() => during.push(agent.store.state));
    };

    await agent.send(chat, { text: "Change two blocks." });

    expect(during).toEqual([
      {
        status: "reviewing",
        areas: [{ id: 1, reasons: ["Changes title."], lastBlockId: "title" }],
      },
      {
        status: "reviewing",
        areas: [
          { id: 1, reasons: ["Changes title."], lastBlockId: "title" },
          { id: 2, reasons: ["Changes p2."], lastBlockId: "p2" },
        ],
      },
    ]);
    expect(agent.store.state).toEqual({
      status: "reviewing",
      areas: [
        { id: 1, reasons: ["Changes title."], lastBlockId: "title" },
        { id: 2, reasons: ["Changes p2."], lastBlockId: "p2" },
      ],
    });
  });

  it("decides on one area at a time, and ends the review after the last area", async ({
    setupEditor,
  }) => {
    const { editor, agent, chat, record, states } = await setup(
      setupEditor,
      twoChanges(),
    );
    await agent.send(chat, { text: "Change two blocks." });

    const [title] = reviewAreas(agent.store.state);
    expect(agent.accept(title)).toEqual({});
    expect(textsOf(editor.document)).toEqual([
      "New title",
      "First paragraph.",
      "Second paragraph.",
    ]);
    // The second area is the first area now.
    expect(reviewAreas(agent.store.state)).toEqual([
      { id: 1, reasons: ["Changes p2."], lastBlockId: "p2" },
    ]);
    expect(editor.isEditable).toBe(false);
    expect(agent.reject(reviewAreas(agent.store.state)[0])).toEqual({});

    expect(textsOf(editor.document)[2]).toBe("Second paragraph.");
    expect(states.at(-1)).toEqual(["idle", true]);
    expect(record.calls.slice(-3)).toEqual([
      "accept 1",
      "reject 1",
      "endReview",
    ]);
  });

  it("refuses an area of an earlier state, and changes nothing", async ({
    setupEditor,
  }) => {
    const { editor, agent, chat, record } = await setup(
      setupEditor,
      twoChanges(),
    );
    await agent.send(chat, { text: "Change two blocks." });
    const [title] = reviewAreas(agent.store.state);
    agent.accept(title);
    const calls = [...record.calls];

    // A second click on the same card, before the page shows the new areas.
    expect(agent.accept(title)).toEqual({ error: "outdated" });

    expect(record.calls).toEqual(calls);
    expect(textsOf(editor.document)[2]).toBe("Second paragraph.");
  });

  it("gives outdated for an area of a review that ended", async ({
    setupEditor,
  }) => {
    const { agent, chat } = await setup(setupEditor, titleChange());
    await agent.send(chat, { text: "Change the title." });
    const [title] = reviewAreas(agent.store.state);
    agent.accept(title);
    expect(agent.store.state.status).toBe("idle");

    expect(agent.accept(title)).toEqual({ error: "outdated" });
    expect(agent.reject(title)).toEqual({ error: "outdated" });
  });

  it("accepts an area while the agent works: the review ends after its last area", async ({
    setupEditor,
  }) => {
    const { editor, agent, chat, record } = await setup(
      setupEditor,
      titleChange(),
    );
    const results: unknown[] = [];
    record.onShow = () => {
      // A click on the card of the change while the agent still answers.
      queueMicrotask(() =>
        results.push(agent.accept(reviewAreas(agent.store.state)[0])),
      );
    };

    await agent.send(chat, { text: "Change the title." });

    expect(results).toEqual([{}]);
    expect(textsOf(editor.document)[0]).toBe("New title");
    expect(agent.store.state.status).toBe("idle");
    expect(editor.isEditable).toBe(true);
  });

  it("continues a kept review when the editor has its document: the editor is read-only, the user decides, and a request continues it", async ({
    setupEditor,
  }) => {
    const { editor, agent, chat, record } = await setup(
      setupEditor,
      [titleEdit("Kept title", "Newest title"), textAnswer("Done.")],
      {
        kept: (editor) => {
          const copy = createProposalEditor(
            editor.schema,
            createProposal(editor.document),
          );
          copy.updateBlock("title", { content: "Kept title" });
          return copy.document;
        },
      },
    );

    expect(agent.store.state.status).toBe("reviewing");
    expect(editor.isEditable).toBe(false);
    expect(record.calls).toEqual(["resumeReview", "show"]);
    // A request continues the kept review: the branch starts no new one.
    await agent.send(chat, { text: "Change the title again." });
    expect(record.calls).not.toContain("startReview");
    agent.acceptAll();
    expect(textsOf(editor.document)[0]).toBe("Newest title");
    expect(editor.isEditable).toBe(true);
  });

  it("passes on the throw of the branch for a kept review that cannot continue: the editor does not open", async ({
    setupEditor,
  }) => {
    await expect(
      setup(setupEditor, [], { kept: () => "changed" }),
    ).rejects.toThrow("The test branch: the document changed.");
  });

  it("ends a kept review that has no change left: the editor is editable", async ({
    setupEditor,
  }) => {
    const { editor, agent, record } = await setup(setupEditor, [], {
      kept: (editor) => editor.document,
    });

    expect(agent.store.state).toEqual({ status: "idle" });
    expect(record.calls).toEqual(["resumeReview", "show", "endReview"]);
    expect(editor.isEditable).toBe(true);
  });

  it("tells the agent the selection of the branch with a request that is about it, and only then", async ({
    setupEditor,
  }) => {
    const { editor, agent, chat, model, record } = await setup(setupEditor, [
      textAnswer("Done."),
      textAnswer("Hello."),
    ]);
    selectText(editor, "First");

    await agent.send(chat, { text: "Translate this.", useSelection: true });

    const [selected, request] = lastRequestTexts(model);
    expect(selected.split("\n")[1]).toBe('The selected text: "First"');
    expect(request).toBe("Translate this.");
    expect(record.calls).toEqual(["selection"]);
    await agent.send(chat, { text: "Hello." });
    expect(lastRequestTexts(model)).toEqual(["Hello."]);
    expect(record.calls.filter((call) => call === "selection")).toHaveLength(1);
  });

  it("ends the run when the app stops its chat: the review keeps the change", async ({
    setupEditor,
  }) => {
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

  it("finishes a tool call after a stop of the chat: its change shows in the review", async ({
    setupEditor,
  }) => {
    const { agent, chat, record } = await setup(setupEditor, titleChange());
    let release = () => {};
    record.hold = new Promise((resolve) => (release = resolve));
    const run = agent.send(chat, { text: "Change the title." });
    await expect.poll(() => record.waiting).toBe(true);

    const stop = chat.stop();
    release();
    await Promise.all([run, stop]);

    // The change of the tool call shows after the stop: the review does not
    // depend on the end of the request.
    expect(record.calls).toContain("show");
    expect(agent.store.state.status).toBe("reviewing");
  });

  it("continues the chat after a stop during a tool call: the next request works", async ({
    setupEditor,
  }) => {
    const { agent, chat, model, record } = await setup(setupEditor, [
      toolCallsAnswer(
        {
          toolName: "editText",
          input: { old: "Title", new: "New title", reason: "" },
        },
        {
          toolName: "editText",
          input: { old: "First paragraph.", new: "One.", reason: "" },
        },
      ),
      textAnswer("Done."),
    ]);
    record.onShow = () => void chat.stop();
    await agent.send(chat, { text: "Change the text." });
    // The stop came before the second tool call of the answer.
    expect(textsOf(record.copy?.document ?? [])).toEqual([
      "New title",
      "First paragraph.",
      "Second paragraph.",
    ]);
    record.onShow = undefined;

    await agent.send(chat, { text: "Continue." });

    expect(chat.status).toBe("ready");
    expect(model.doStreamCalls).toHaveLength(2);
  });

  it("continues the chat after a stop while the model writes a tool call: the next request works", async ({
    setupEditor,
  }) => {
    const { agent, chat, model } = await setup(setupEditor, [
      unfinishedToolCallAnswer("editText"),
      textAnswer("Done."),
    ]);
    const run = agent.send(chat, { text: "Change the title." });
    await expect
      .poll(() => lastPartState(chat.messages))
      .toBe("input-streaming");
    await chat.stop();
    await run;
    expect(agent.store.state.status).toBe("idle");

    await agent.send(chat, { text: "Continue." });

    // The AI SDK leaves a tool call without its full input out of a request.
    expect(chat.status).toBe("ready");
    expect(model.doStreamCalls).toHaveLength(2);
    expect(lastRequestTexts(model)).toEqual(["Continue."]);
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

  // A request after a failed request. The Retry of the AI menu is such a
  // request: it sends a new message, as a user who types "continue".

  it("continues the chat after a request that got no answer: the next request works", async ({
    setupEditor,
  }) => {
    const { agent, chat, model } = await setup(setupEditor, [
      failedAnswer("The provider failed."),
      textAnswer("Done."),
    ]);
    await agent.send(chat, { text: "Change the title." });
    expect(chat.status).toBe("error");

    await agent.send(chat, { text: "Continue." });

    expect(chat.status).toBe("ready");
    // The first request with the read of the editor, and the new request.
    expect(lastPromptRoles(model)).toEqual(["user", "user"]);
  });

  it("continues the chat after a failure in the middle of a text: the agent has the start of its text, and the request ends with the message of the user", async ({
    setupEditor,
  }) => {
    const { agent, chat, model } = await setup(setupEditor, [
      // The answer starts with the text "The new", and then fails.
      brokenAnswer("The provider failed."),
      textAnswer("Done."),
    ]);
    await agent.send(chat, { text: "Change the title." });
    expect(chat.status).toBe("error");

    await agent.send(chat, { text: "Continue." });

    expect(chat.status).toBe("ready");
    // A provider can refuse a request that ends with a text of the agent.
    expect(lastPromptRoles(model)).toEqual(["user", "assistant", "user"]);
    expect(JSON.stringify(model.doStreamCalls[1].prompt)).toContain("The new");
  });

  it("continues the chat after a failure while the model writes a tool call: the next request works, without that call", async ({
    setupEditor,
  }) => {
    const { agent, chat, model } = await setup(setupEditor, [
      brokenToolCallAnswer("editText", "The provider failed."),
      textAnswer("Done."),
    ]);
    await agent.send(chat, { text: "Change the title." });
    expect(chat.status).toBe("error");
    expect(lastPartState(chat.messages)).toBe("input-streaming");

    await agent.send(chat, { text: "Continue." });

    // The AI SDK leaves a tool call without its full input out of a request.
    expect(chat.status).toBe("ready");
    expect(toolCallNames(model)).toEqual([]);
  });

  it("continues the chat after a failure that came after a change: the agent has its tool call and the result, and the review continues", async ({
    setupEditor,
  }) => {
    const { agent, chat, model } = await setup(setupEditor, [
      titleEdit("Title", "New title"),
      brokenAnswer("The provider failed."),
      textAnswer("Done."),
    ]);
    await agent.send(chat, { text: "Change the title." });
    expect(chat.status).toBe("error");
    expect(agent.store.state.status).toBe("reviewing");

    await agent.send(chat, { text: "Continue." });

    expect(chat.status).toBe("ready");
    expect(agent.store.state.status).toBe("reviewing");
    // The agent knows its change: it does not have to make it again.
    expect(toolCallNames(model)).toEqual(["editText"]);
    expect(toolResultTexts(model.doStreamCalls[2])).toHaveLength(1);
  });

  it("continues the chat after an answer that the limit of the output tokens cut: the next request works", async ({
    setupEditor,
  }) => {
    const { agent, chat, model } = await setup(setupEditor, [
      cutOffAnswer("The new title is"),
      textAnswer("Done."),
    ]);
    await agent.send(chat, { text: "Change the title." });
    // A cut answer is not an error of the chat.
    expect(chat.status).toBe("ready");

    await agent.send(chat, { text: "Continue." });

    expect(chat.status).toBe("ready");
    expect(lastPromptRoles(model).at(-1)).toBe("user");
    expect(JSON.stringify(model.doStreamCalls[1].prompt)).toContain(
      "The new title is",
    );
  });

  it.for([
    [
      "the server answered with an error status",
      async () => new Response("An error of the server.", { status: 500 }),
    ],
    [
      "reached no server",
      async (): Promise<Response> => {
        throw new TypeError("Failed to fetch");
      },
    ],
  ] as const)(
    "continues the chat after a request that %s: the next request works",
    async ([, failure], { setupEditor }) => {
      const { agent, model } = await setup(setupEditor, [textAnswer("Done.")]);
      // A chat over HTTP: its first request fails, and each later request
      // reaches the agent of the model.
      let requests = 0;
      const transport = new DefaultChatTransport<AgentMessage>({
        api: "/chat",
        fetch: async (_url, init) => {
          requests += 1;
          if (requests === 1) {
            return failure();
          }
          if (typeof init?.body !== "string") {
            throw new Error("The request of the chat has no text body");
          }
          return createAgentUIStreamResponse({
            agent: markdownAgent(model),
            uiMessages: JSON.parse(init.body).messages,
          });
        },
      });
      const chat = appChat(agent.target, transport, {
        tools: markdownToolImplementations,
      });
      await agent.send(chat, { text: "Change the title." });
      expect(chat.status).toBe("error");

      await agent.send(chat, { text: "Continue." });

      expect(chat.status).toBe("ready");
      // The first request with the read of the editor, and the new request.
      expect(lastPromptRoles(model)).toEqual(["user", "user"]);
    },
  );

  it("gives the throw of the request to the caller", async ({
    setupEditor,
  }) => {
    const { agent, chat } = await setup(setupEditor, titleChange());
    chat.sendMessage = () => Promise.reject(new Error("A fault of the app."));

    await expect(
      agent.send(chat, { text: "Change the title." }),
    ).rejects.toThrow("A fault of the app.");
  });

  it("runs a step with no change on the document of the editor: no review opens", async ({
    setupEditor,
  }) => {
    const { editor, agent, record, states } = await setup(
      setupEditor,
      titleChange(),
    );

    const output = await agent.target.step(
      (document) => ({ output: textsOf(document.document)[0] }),
      "call-1",
    );

    expect(output).toBe("Title");
    expect(record.calls).toEqual([]);
    expect(states).toEqual([]);
    expect(editor.isEditable).toBe(true);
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

  it("runs the first change of a review one time: on the document of the editor, and then into the branch", async ({
    setupEditor,
  }) => {
    const { editor, agent, record } = await setup(setupEditor, []);
    let runs = 0;

    const output = await agent.target.step<string>((document) => {
      runs++;
      return {
        change: {
          operations: operationsForTexts(document, [
            "New title",
            "First paragraph.",
            "Second paragraph.",
          ]),
          reason: "A reason.",
        },
        output: (after) => textsOf(after.document)[0],
      };
    }, "call-1");

    expect(runs).toBe(1);
    expect(output).toBe("New title");
    expect(record.calls).toEqual(["startReview", "show"]);
    expect(textsOf(record.copy?.document ?? [])[0]).toBe("New title");
    expect(textsOf(editor.document)[0]).toBe("Title");
  });
});

/** The areas of a state with a review. */
function reviewAreas(state: DocumentAgentState): readonly ReviewArea[] {
  if (state.status === "idle") {
    throw new Error("The state has no review");
  }
  return state.areas;
}

/** The roles of the messages that the model got in its last call, without the instructions. */
function lastPromptRoles(model: MockLanguageModelV4): string[] {
  const prompt = model.doStreamCalls.at(-1)?.prompt ?? [];
  return prompt
    .map((message) => message.role)
    .filter((role) => role !== "system");
}

/** The names of the tools of the tool calls that the model got in its last call. */
function toolCallNames(model: MockLanguageModelV4): string[] {
  const prompt = model.doStreamCalls.at(-1)?.prompt ?? [];
  return prompt.flatMap((message) =>
    message.role === "assistant"
      ? message.content.flatMap((part) =>
          part.type === "tool-call" ? [part.toolName] : [],
        )
      : [],
  );
}

/** The state of the last part of the last message, if it is a tool call. */
function lastPartState(messages: readonly UIMessage[]): string | undefined {
  const part = messages.at(-1)?.parts.at(-1);
  if (part === undefined || !isToolUIPart(part)) {
    return undefined;
  }
  return part.state;
}

describe("the option acceptAtOnce", () => {
  it("puts each change of the agent into the document at once: no suggestion shows, and the state stays idle", async ({
    setupEditor,
  }) => {
    const { editor, agent, chat, record, states } = await setup(
      setupEditor,
      titleChange(),
      { acceptAtOnce: true },
    );

    await agent.send(chat, { text: "Change the title." });

    expect(textsOf(editor.document)[0]).toBe("New title");
    expect(record.calls).toEqual(["startReview", "acceptAll", "endReview"]);
    expect(states).toEqual([["idle", true]]);
  });

  it("puts a kept review into the document when the editor has its document", async ({
    setupEditor,
  }) => {
    const { editor, agent, record } = await setup(setupEditor, [], {
      acceptAtOnce: true,
      kept: (editor) => {
        const copy = createProposalEditor(
          editor.schema,
          createProposal(editor.document),
        );
        copy.updateBlock("title", { content: "Kept title" });
        return copy.document;
      },
    });

    expect(textsOf(editor.document)[0]).toBe("Kept title");
    expect(record.calls).toEqual(["resumeReview", "acceptAll", "endReview"]);
    expect(agent.store.state).toEqual({ status: "idle" });
    expect(editor.isEditable).toBe(true);
  });
});
