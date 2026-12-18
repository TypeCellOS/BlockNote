import type { BlockNoteEditor } from "@blocknote/core";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect } from "vite-plus/test";

import {
  createProposal,
  createProposalEditor,
  type Proposal,
  withEntry,
} from "./index.js";
import { testDocument, textsOf } from "../testUtil.js";
import {
  appChat,
  modelWithTwoEditsInOneAnswer,
  documentReadTexts,
  textAnswer,
  toolCallsAnswer,
  transportOf,
} from "../testUtilChat.js";
import { sendMessageWithDocument } from "../client/sendMessageWithDocument.js";
import {
  markdownToolImplementations,
  markdownToolkitImplementation,
} from "../markdown/index.js";
import { createProposalTarget } from "./target.js";

// A run of the agent on a proposal, with the parts of an app (see
// `testUtilChat.ts`): the tool calls change the proposal document, and the
// document of the editor stays as it is.
//
// Browser tests: the markdown conversions of BlockNote need a DOM.

/** An edit of a text, with a reason. */
function edit(old: string, replacement: string, reason: string) {
  return toolCallsAnswer({
    toolName: "editText",
    input: { old, new: replacement, reason },
  });
}

/**
 * A chat whose tool calls go to a proposal, as a tab does it: the tab keeps
 * the proposal, and gives it each entry. `kept` is a proposal that the run
 * continues (a new proposal for the document of the editor if there is
 * none).
 */
function proposalChat(
  editor: BlockNoteEditor<any, any, any>,
  model: MockLanguageModelV4,
  kept?: Proposal,
) {
  let proposal = kept ?? createProposal(editor.document);
  const target = createProposalTarget({
    editor: createProposalEditor(editor.schema, proposal),
    onEntry: (entry) => {
      proposal = withEntry(proposal, entry);
    },
  });
  const chat = appChat(target, transportOf(model), {
    tools: markdownToolImplementations,
  });
  return {
    send: (text: string) =>
      sendMessageWithDocument(
        chat,
        { text },
        { toolkit: markdownToolkitImplementation, target },
      ),
    proposal: () => proposal,
    /** The texts of the blocks of the proposal document, from a replay. */
    texts: () =>
      textsOf(createProposalEditor(editor.schema, proposal).document),
    /** The document of the editor that the target keeps for the run. */
    targetDocument: () =>
      target.step(
        (targetEditor) => ({ output: targetEditor.document }),
        "probe",
      ),
  };
}

describe("createProposalTarget", () => {
  it("puts the change of a tool call into the proposal, not into the document of the editor", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: false,
      initialContent: testDocument,
      trailingBlock: false,
    });
    const before = editor.document;
    const model = new MockLanguageModelV4({
      doStream: [
        edit("Title", "A new title", "The user asked for a new title."),
        textAnswer("Done."),
      ],
    });
    const run = proposalChat(editor, model);

    await run.send("Give the document a new title.");

    expect(editor.document).toEqual(before);
    // One entry for the tool call, with its ID and its reason.
    expect(run.proposal()).toMatchObject({
      origin: before,
      entries: [
        {
          type: "tool-call",
          toolCallId: expect.any(String),
          reason: "The user asked for a new title.",
        },
      ],
    });
    expect(run.texts()).toEqual([
      "A new title",
      "First paragraph.",
      "Second paragraph.",
    ]);
  });

  it("gives no entry for a read, and none for a tool call that failed", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: false,
      initialContent: testDocument,
      trailingBlock: false,
    });
    const model = new MockLanguageModelV4({
      doStream: [
        toolCallsAnswer({ toolName: "readDocument", input: {} }),
        edit("A text that is not there", "A new title", "A reason."),
        textAnswer("I cannot find the text."),
      ],
    });
    const run = proposalChat(editor, model);

    await run.send("Give the document a new title.");

    expect(run.proposal().entries).toEqual([]);
  });

  it("lets a later tool call build on an earlier one, also for two calls of one answer", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: false,
      initialContent: testDocument,
      trailingBlock: false,
    });
    // The second edit of the answer needs the text of the first one.
    const run = proposalChat(editor, modelWithTwoEditsInOneAnswer());

    await run.send("Change the first paragraph two times.");

    expect(run.proposal().entries).toHaveLength(2);
    expect(run.texts()).toEqual(["Title", "Uno.", "Second paragraph."]);
    // The document as it was after the first tool call: the proposal with
    // only its first entry.
    const afterFirst = {
      ...run.proposal(),
      entries: run.proposal().entries.slice(0, 1),
    };
    expect(
      textsOf(createProposalEditor(editor.schema, afterFirst).document),
    ).toEqual(["Title", "One.", "Second paragraph."]);
  });

  it("continues a kept proposal: the agent gets the proposal document, and its next change builds on it", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: false,
      initialContent: testDocument,
      trailingBlock: false,
    });
    const first = proposalChat(
      editor,
      new MockLanguageModelV4({
        doStream: [
          edit("Title", "A new title", "A reason."),
          textAnswer("Done."),
        ],
      }),
    );
    await first.send("Give the document a new title.");
    // The proposal as a server or a reload has it: plain JSON.
    const kept: Proposal = JSON.parse(JSON.stringify(first.proposal()));
    const model = new MockLanguageModelV4({
      doStream: [
        edit("A new title", "A different title", "A second reason."),
        textAnswer("Done."),
      ],
    });
    const second = proposalChat(editor, model, kept);

    await second.send("Change the title again.");

    // The read of the editor for the agent gave the proposal document.
    expect(documentReadTexts(model.doStreamCalls[0])).toEqual([
      "# A new title\n\nFirst paragraph.\n\nSecond paragraph.\n",
    ]);
    expect(second.proposal().entries).toHaveLength(2);
    expect(second.texts()[0]).toBe("A different title");
    expect(textsOf(editor.document)[0]).toBe("Title");
  });

  // Fails since the merge of main: the markdown of main loses an empty
  // paragraph (pull request #3450 repairs it).
  it.fails("KNOWN: gives a proposal whose replay is the document of the target, also after a call that removed each block", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: false,
      initialContent: testDocument,
      trailingBlock: false,
    });
    const model = new MockLanguageModelV4({
      doStream: [
        toolCallsAnswer({
          toolName: "writeDocument",
          input: {
            markdown: "",
            reason: "The user asked for an empty document.",
          },
        }),
        textAnswer("Done."),
      ],
    });
    const run = proposalChat(editor, model);

    await run.send("Remove everything.");

    expect(run.proposal().entries).toHaveLength(1);
    // The editor of the target added an empty paragraph by itself. A
    // replay has the same paragraph, with the same ID.
    const replay = createProposalEditor(editor.schema, run.proposal()).document;
    expect(replay).toEqual(await run.targetDocument());
    expect(textsOf(replay)).toEqual([""]);
  });
});
