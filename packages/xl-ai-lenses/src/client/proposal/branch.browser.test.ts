import {
  BlockNoteSchema,
  createBlockSpec,
  createExtension,
  defaultBlockSpecs,
  type PartialBlock,
} from "@blocknote/core";
import { isToolUIPart, type UIMessage } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, type TestContext, vi } from "vite-plus/test";

import type { SetupEditor } from "../../../../../tests/src/commands/browser/setupEditor.js";
import {
  createProposal,
  createProposalEditor,
  createProposalTarget,
  hasOpenChanges,
  type KeptProposal,
  type Proposal,
  withEntry,
} from "../../proposal/index.js";
import {
  markdownToolImplementations,
  markdownToolkitImplementation,
} from "../../markdown/index.js";
import {
  rowsOf,
  selectText,
  suggestionsOf,
  testDocument,
  textsOf,
} from "../../testUtil.js";
import {
  appChat,
  lastRequestTexts,
  documentReadTexts,
  textAnswer,
  titleEdit,
  toolCallsAnswer,
  toolResultTexts,
  transportOf,
} from "../../testUtilChat.js";
import { alertDocument, contextAlertSchema } from "../../testUtilBlocks.js";
import { DocumentAgentExtension } from "../../testUtilDisplay.js";
import { markText } from "../../testUtilMarks.js";
import { hashText } from "../../tools/index.js";
import {
  appStore,
  areaReasons,
  areasOf,
  displayOf,
  edit,
  reviewerOf,
  saved,
  threeChanges,
  typesOf,
} from "../../testUtilReview.js";
import { sendMessageWithDocument } from "../sendMessageWithDocument.js";
import type { ProposalOptions } from "./branch.js";

// The review of a proposal in a mounted editor: the editor has only the
// extension, which adds the suggestion marks itself. The tests run on each
// of the two displays (see `testUtilDisplay.ts`).
//
// The first groups use the fixture `setup`. Each later group is one
// scenario with its own fixture `reviewer`, in its `describe`.

/**
 * An extension with the key of the Yjs bindings of core: for the code of
 * the display, the editor is then bound to a Y.Doc.
 */
const BoundToYDoc = createExtension({ key: "collaboration" });

async function setup(
  setupEditor: SetupEditor,
  answers: ReturnType<typeof textAnswer>[],
  {
    boundToYDoc = false,
    initialContent = testDocument,
  }: { boundToYDoc?: boolean; initialContent?: PartialBlock[] } = {},
) {
  const { editor } = await setupEditor({
    mountType: "dom",
    initialContent,
    trailingBlock: false,
    extensions: [
      DocumentAgentExtension({ toolkit: markdownToolkitImplementation }),
      ...(boundToYDoc ? [BoundToYDoc] : []),
    ],
  });
  const agent = editor.getExtension(DocumentAgentExtension);
  if (agent === undefined) {
    throw new Error("The editor has no document agent extension");
  }
  const model = new MockLanguageModelV4({ doStream: answers });
  const chat = appChat(agent.target, transportOf(model), {
    tools: markdownToolImplementations,
  });
  const origin = editor.document;
  let changes = 0;
  editor.onChange(() => {
    changes += 1;
  });
  return { editor, agent, chat, model, origin, changes: () => changes };
}

/** A model that changes the title, then answers. */
function titleChange() {
  return [titleEdit("Title", "New title"), textAnswer("Done.")];
}

/**
 * A model that changes the title and the second paragraph, with a reason
 * for each change: two areas.
 */
function twoChanges() {
  return [
    edit("Title", "New title", "A clearer title."),
    edit("Second paragraph.", "Second text.", "A shorter text."),
    textAnswer("Done."),
  ];
}

describe("DocumentAgentExtension", () => {
  it("shows the changes of the agent as suggestions, and keeps the document to save", async ({
    setupEditor,
  }) => {
    const { editor, agent, chat, origin, changes } = await setup(
      setupEditor,
      titleChange(),
    );

    await agent.send(chat, { text: "Change the title." });

    // The tool call has no reason.
    expect(agent.store.state).toEqual({
      status: "reviewing",
      areas: [{ id: 1, reasons: [], lastBlockId: "title" }],
    });
    expect(suggestionsOf(editor.prosemirrorState.doc)).toEqual([
      "deletion 1: T",
      "insertion 1: New t",
    ]);
    expect(agent.mainDocument()).toEqual(origin);
    // The display is not a change of the document.
    expect(changes()).toBe(0);
    expect(editor.isEditable).toBe(false);
  });

  it("accepts all: the changes go into the document as one step of the undo history", async ({
    setupEditor,
  }) => {
    const { editor, agent, chat, changes } = await setup(
      setupEditor,
      titleChange(),
    );
    await agent.send(chat, { text: "Change the title." });

    agent.acceptAll();

    expect(textsOf(editor.document)[0]).toBe("New title");
    expect(suggestionsOf(editor.prosemirrorState.doc)).toEqual([]);
    expect(changes()).toBe(1);
    editor.undo();
    expect(textsOf(editor.document)[0]).toBe("Title");
  });

  it("rejects all: the document is the origin again", async ({
    setupEditor,
  }) => {
    const { editor, agent, chat, origin, changes } = await setup(
      setupEditor,
      titleChange(),
    );
    await agent.send(chat, { text: "Change the title." });

    agent.rejectAll();

    expect(editor.document).toEqual(origin);
    expect(suggestionsOf(editor.prosemirrorState.doc)).toEqual([]);
    expect(changes()).toBe(0);
  });

  it("ends the review after a run that changed nothing: nothing shows, and the editor is editable", async ({
    setupEditor,
  }) => {
    const { editor, agent, chat } = await setup(setupEditor, [
      textAnswer("The document has no spelling mistakes."),
    ]);

    await agent.send(chat, { text: "Correct the spelling mistakes." });

    expect(agent.store.state.status).toBe("idle");
    expect(suggestionsOf(editor.prosemirrorState.doc)).toEqual([]);
    expect(editor.isEditable).toBe(true);
  });

  it("ends the review after a run that changed nothing, also after an earlier review of the document", async ({
    setupEditor,
  }) => {
    const { editor, agent, chat } = await setup(setupEditor, [
      ...titleChange(),
      textAnswer("The document has no spelling mistakes."),
    ]);
    await agent.send(chat, { text: "Change the title." });
    agent.acceptAll();

    await agent.send(chat, { text: "Correct the spelling mistakes." });

    expect(agent.store.state.status).toBe("idle");
    expect(suggestionsOf(editor.prosemirrorState.doc)).toEqual([]);
    expect(editor.isEditable).toBe(true);
  });

  it("refuses an editor that is bound to a Y.Doc: the editor does not open", async ({
    setupEditor,
  }) => {
    await expect(
      setup(setupEditor, titleChange(), { boundToYDoc: true }),
    ).rejects.toThrow("The editor is bound to a Y.Doc");
  });

  it("refuses the first change of the agent on a document with suggestion marks of a different source, and changes nothing", async ({
    setupEditor,
  }) => {
    const { editor, agent, chat } = await setup(setupEditor, titleChange());
    // For example a suggestion mode of the app with the same marks.
    editor.transact((tr) => markText(tr, "First", "insertion", 99));
    const marks = suggestionsOf(editor.prosemirrorState.doc);

    await agent.send(chat, { text: "Change the title." });

    // The tool call fails as a fault: a display would remove the marks, and
    // an inserted text with them.
    expect(chat.status).toBe("error");
    expect(chat.error?.message).toBe(
      "The document of the editor has suggestion marks: from a display of a proposal, or from a different source",
    );
    expect(suggestionsOf(editor.prosemirrorState.doc)).toEqual(marks);
    expect(textsOf(editor.document)[1]).toBe("First paragraph.");
    expect(agent.store.state.status).toBe("idle");
    expect(editor.isEditable).toBe(true);
  });

  it("continues the proposal with a request during the review: the agent changes its own change", async ({
    setupEditor,
  }) => {
    const { editor, agent, chat, origin } = await setup(setupEditor, [
      ...titleChange(),
      titleEdit("New title", "Newer title"),
      textAnswer("Done."),
    ]);
    await agent.send(chat, { text: "Change the title." });

    await agent.send(chat, { text: "Change it again." });

    expect(chat.status).toBe("ready");
    // The display shows the two changes as one, from the origin.
    expect(suggestionsOf(editor.prosemirrorState.doc)).toEqual([
      "deletion 1: T",
      "insertion 1: Newer t",
    ]);
    expect(agent.mainDocument()).toEqual(origin);
    agent.acceptAll();
    expect(textsOf(editor.document)[0]).toBe("Newer title");
  });

  it("gives each area the reasons of the tool calls that changed its blocks", async ({
    setupEditor,
  }) => {
    const { agent, chat } = await setup(setupEditor, twoChanges());

    await agent.send(chat, { text: "Improve the text." });

    expect(areaReasons(agent.store.state)).toEqual([
      { id: 1, reasons: ["A clearer title."] },
      { id: 2, reasons: ["A shorter text."] },
    ]);
  });

  it("accepts one area: it goes into the document as one step of the undo history, and the other area stays", async ({
    setupEditor,
  }) => {
    const { editor, agent, chat, changes } = await setup(
      setupEditor,
      twoChanges(),
    );
    await agent.send(chat, { text: "Improve the text." });

    agent.accept(areasOf(agent.store.state)[0]);

    expect(textsOf(agent.mainDocument())).toEqual([
      "New title",
      "First paragraph.",
      "Second paragraph.",
    ]);
    expect(changes()).toBe(1);
    expect(areaReasons(agent.store.state)).toEqual([
      { id: 1, reasons: ["A shorter text."] },
    ]);
    expect(editor.isEditable).toBe(false);
    agent.reject(areasOf(agent.store.state)[0]);
    expect(agent.store.state.status).toBe("idle");
    editor.undo();
    expect(textsOf(editor.document)[0]).toBe("Title");
  });

  it("rejects one area: the document does not change, and the proposal keeps the other area", async ({
    setupEditor,
  }) => {
    const { agent, chat, origin, changes } = await setup(
      setupEditor,
      twoChanges(),
    );
    await agent.send(chat, { text: "Improve the text." });

    agent.reject(areasOf(agent.store.state)[0]);

    expect(agent.mainDocument()).toEqual(origin);
    expect(changes()).toBe(0);
    expect(areaReasons(agent.store.state)).toEqual([
      { id: 1, reasons: ["A shorter text."] },
    ]);
    agent.acceptAll();
    expect(textsOf(agent.mainDocument())).toEqual([
      "Title",
      "First paragraph.",
      "Second text.",
    ]);
  });

  it("gives the proposal document after an accept of each area, one at a time, also of two areas in one block", async ({
    setupEditor,
  }) => {
    const { agent, chat } = await setup(setupEditor, [
      edit("Title", "New title", "A clearer title."),
      edit("Second paragraph.", "Other paragraph!", "More energy."),
      textAnswer("Done."),
    ]);
    await agent.send(chat, { text: "Improve the text." });
    // "Second" and "." are two areas: unchanged text is between them.
    expect(areasOf(agent.store.state)).toHaveLength(3);

    for (let decision = 0; decision < 3; decision++) {
      agent.accept(areasOf(agent.store.state)[0]);
    }

    expect(agent.store.state.status).toBe("idle");
    expect(textsOf(agent.mainDocument())).toEqual([
      "New title",
      "First paragraph.",
      "Other paragraph!",
    ]);
  });

  it("gives the document after a reject of each area, one at a time", async ({
    setupEditor,
  }) => {
    const { agent, chat, origin } = await setup(setupEditor, [
      edit("Title", "New title", "A clearer title."),
      edit("Second paragraph.", "Other paragraph!", "More energy."),
      textAnswer("Done."),
    ]);
    await agent.send(chat, { text: "Improve the text." });

    // From the last area to the first area.
    for (let decision = 0; decision < 3; decision++) {
      const areas = areasOf(agent.store.state);
      agent.reject(areas[areas.length - 1]);
    }

    expect(agent.store.state.status).toBe("idle");
    expect(agent.mainDocument()).toEqual(origin);
  });

  it("continues the review after a reject of one area on the document without the rejected change", async ({
    setupEditor,
  }) => {
    const { agent, chat } = await setup(setupEditor, [
      ...twoChanges(),
      edit("Second paragraph.", "Second line.", "Another try."),
      textAnswer("Done."),
    ]);
    await agent.send(chat, { text: "Improve the text." });
    agent.reject(areasOf(agent.store.state)[1]);

    // The agent reads the document again: its change of the second
    // paragraph is not in it.
    await agent.send(chat, {
      text: "Change the last paragraph in a different way.",
    });

    agent.acceptAll();
    expect(textsOf(agent.mainDocument())).toEqual([
      "New title",
      "First paragraph.",
      "Second line.",
    ]);
  });

  it("ends the review with a reject of all after a change of the document by a different writer", async ({
    setupEditor,
  }) => {
    const { editor, agent, chat } = await setup(setupEditor, twoChanges());
    await agent.send(chat, { text: "Improve the text." });
    editor.updateBlock("p1", { content: "A change of the app." });

    agent.rejectAll();

    expect(agent.store.state.status).toBe("idle");
    expect(editor.isEditable).toBe(true);
    expect(textsOf(editor.document)[1]).toBe("A change of the app.");
  });

  it("refuses a decision after a change of the document by a different writer", async ({
    setupEditor,
  }) => {
    const { editor, agent, chat } = await setup(setupEditor, twoChanges());
    await agent.send(chat, { text: "Improve the text." });
    // The app writes to the document during the review.
    editor.updateBlock("p1", { content: "A change of the app." });

    expect(() => agent.accept(areasOf(agent.store.state)[0])).toThrow(
      "The document changed during the run or the review of the agent",
    );
  });

  it("gives the document without a change of style: for a save, and after a reject of all", async ({
    setupEditor,
  }) => {
    const { editor, agent, chat, origin } = await setup(
      setupEditor,
      [
        toolCallsAnswer({
          toolName: "writeDocument",
          input: { markdown: "One **two three** four.\n", reason: "Bold." },
        }),
        textAnswer("Done."),
      ],
      {
        initialContent: [
          {
            id: "p",
            type: "paragraph",
            content: [
              { type: "text", text: "One ", styles: {} },
              { type: "text", text: "two three", styles: { italic: true } },
              { type: "text", text: " four.", styles: {} },
            ],
          },
        ],
      },
    );
    await agent.send(chat, { text: "Make it bold." });

    expect(agent.mainDocument()).toEqual(origin);
    agent.rejectAll();
    expect(editor.document).toEqual(origin);
  });

  it("gives the document without a change of a block that a later tool call moved: for a save, and after a reject of all", async ({
    setupEditor,
  }) => {
    const { editor, agent, chat, origin } = await setup(setupEditor, [
      edit("Second paragraph.", "Second text.", "A shorter text."),
      toolCallsAnswer({
        toolName: "writeDocument",
        input: {
          markdown: "Second text.\n\n# Title\n\nFirst paragraph.\n",
          reason: "The second paragraph first.",
        },
      }),
      textAnswer("Done."),
    ]);
    await agent.send(chat, { text: "Shorten and move." });

    expect(agent.mainDocument()).toEqual(origin);
    agent.rejectAll();
    expect(editor.document).toEqual(origin);
  });

  it("accepts each place of a block that one tool call changed and a later tool call moved", async ({
    setupEditor,
  }) => {
    const { editor, agent, chat } = await setup(setupEditor, [
      edit("Second paragraph.", "Second text.", "A shorter text."),
      toolCallsAnswer({
        toolName: "writeDocument",
        input: {
          markdown: "Second text.\n\n# Title\n\nFirst paragraph.\n",
          reason: "The second paragraph first.",
        },
      }),
      textAnswer("Done."),
    ]);
    await agent.send(chat, { text: "Shorten and move." });
    expect(areasOf(agent.store.state)).toHaveLength(2);

    agent.accept(areasOf(agent.store.state)[0]);
    agent.accept(areasOf(agent.store.state)[0]);

    expect(agent.store.state.status).toBe("idle");
    expect(textsOf(editor.document)).toEqual([
      "Second text.",
      "Title",
      "First paragraph.",
    ]);
  });

  it("keeps the props of a block whose type the agent changes, after a reject", async ({
    setupEditor,
  }) => {
    const { editor, agent, chat, origin } = await setup(
      setupEditor,
      headingChange(),
      { initialContent: centeredLine },
    );
    await agent.send(chat, { text: "Make a heading." });

    agent.rejectAll();

    expect(editor.document).toEqual(origin);
  });

  it("keeps the props of a block whose type the agent changes, in the next display of the run and after an accept", async ({
    setupEditor,
  }) => {
    const { editor, agent, chat } = await setup(
      setupEditor,
      [
        edit("A line.", "### A line.", "A heading."),
        edit("### A line.", "### A short line.", "A clearer text."),
        textAnswer("Done."),
      ],
      { initialContent: centeredLine },
    );
    await agent.send(chat, { text: "Make a heading." });
    // The second display needs the document without the first display.
    expect(chat.status).toBe("ready");

    agent.acceptAll();

    expect(editor.document[0]).toEqual(
      expect.objectContaining({
        type: "heading",
        props: expect.objectContaining({
          level: 3,
          textAlignment: "center",
          textColor: "red",
        }),
      }),
    );
    expect(textsOf(editor.document)).toEqual(["A short line."]);
  });

  it("keeps the props of a block whose type the agent changes, after an accept of its area", async ({
    setupEditor,
  }) => {
    const { editor, agent, chat } = await setup(setupEditor, headingChange(), {
      initialContent: centeredLine,
    });
    await agent.send(chat, { text: "Make a heading." });

    agent.accept(areasOf(agent.store.state)[0]);

    expect(editor.document[0]).toEqual(
      expect.objectContaining({
        type: "heading",
        props: expect.objectContaining({
          level: 3,
          textAlignment: "center",
          textColor: "red",
        }),
      }),
    );
  });
});

describe("DocumentAgentExtension: the reasons of an area", () => {
  const words: PartialBlock[] = [
    { id: "p", type: "paragraph", content: "The quick fox jumps over it." },
    { id: "q", type: "paragraph", content: "Other text." },
  ];

  it("gives each of two changes in one block the reason of its own tool call", async ({
    setupEditor,
  }) => {
    const { agent, chat } = await setup(
      setupEditor,
      [
        edit("quick", "fast", "A shorter word."),
        edit("jumps", "leaps", "A stronger word."),
        edit("Other text.", "More text.", "A second block."),
        textAnswer("Done."),
      ],
      { initialContent: words },
    );

    await agent.send(chat, { text: "Improve the words." });

    expect(areaReasons(agent.store.state)).toEqual([
      { id: 1, reasons: ["A shorter word."] },
      { id: 2, reasons: ["A stronger word."] },
      { id: 3, reasons: ["A second block."] },
    ]);
  });

  it("gives each area the reason of its own tool call, also for two tool calls in one answer of the model", async ({
    setupEditor,
  }) => {
    const { agent, chat } = await setup(
      setupEditor,
      [
        toolCallsAnswer(
          {
            toolName: "editText",
            input: { old: "quick", new: "fast", reason: "A shorter word." },
          },
          {
            toolName: "editText",
            input: { old: "jumps", new: "leaps", reason: "A stronger word." },
          },
        ),
        textAnswer("Done."),
      ],
      { initialContent: words },
    );

    await agent.send(chat, { text: "Improve the words." });

    expect(areaReasons(agent.store.state)).toEqual([
      { id: 1, reasons: ["A shorter word."] },
      { id: 2, reasons: ["A stronger word."] },
    ]);
  });

  it("gives an area the reasons of the two tool calls that changed the same text", async ({
    setupEditor,
  }) => {
    const { agent, chat } = await setup(
      setupEditor,
      [
        edit("quick", "fast", "A shorter word."),
        edit("jumps", "leaps", "A stronger word."),
        edit("fast", "rapid", "A better word."),
        textAnswer("Done."),
      ],
      { initialContent: words },
    );

    await agent.send(chat, { text: "Improve the words." });

    // The first tool call removed "quick", and the third one wrote "rapid".
    expect(areaReasons(agent.store.state)).toEqual([
      { id: 1, reasons: ["A shorter word.", "A better word."] },
      { id: 2, reasons: ["A stronger word."] },
    ]);
  });

  it("keeps the reason of each area after a decision on a different area of the block, and after a later request", async ({
    setupEditor,
  }) => {
    const { agent, chat } = await setup(
      setupEditor,
      [
        edit("quick", "fast", "A shorter word."),
        edit("jumps", "leaps", "A stronger word."),
        edit("over it", "over the fence", "More detail."),
        textAnswer("Done."),
        edit("The", "That", "A different start."),
        textAnswer("Done."),
      ],
      { initialContent: words },
    );
    await agent.send(chat, { text: "Improve the words." });

    agent.reject(areasOf(agent.store.state)[0]);
    expect(areaReasons(agent.store.state)).toEqual([
      { id: 1, reasons: ["A stronger word."] },
      { id: 2, reasons: ["More detail."] },
    ]);
    agent.accept(areasOf(agent.store.state)[0]);
    expect(areaReasons(agent.store.state)).toEqual([
      { id: 1, reasons: ["More detail."] },
    ]);

    await agent.send(chat, { text: "Change the start." });

    expect(areaReasons(agent.store.state)).toEqual([
      { id: 1, reasons: ["A different start."] },
      { id: 2, reasons: ["More detail."] },
    ]);
  });

  it("gives the new place of a moved block the reasons of the move and of the change of its text, and the old place only the reason of the move", async ({
    setupEditor,
  }) => {
    const { agent, chat } = await setup(
      setupEditor,
      [
        edit("Other text.", "More text.", "A different text."),
        toolCallsAnswer({
          toolName: "writeDocument",
          input: {
            markdown: "More text.\n\nThe quick fox jumps over it.\n",
            reason: "A better order.",
          },
        }),
        textAnswer("Done."),
      ],
      { initialContent: words },
    );

    await agent.send(chat, { text: "Improve the text." });

    expect(areaReasons(agent.store.state)).toEqual([
      { id: 1, reasons: ["A different text.", "A better order."] },
      { id: 2, reasons: ["A better order."] },
    ]);
  });

  it("gives the areas of a later review of the document the reasons of their own tool calls", async ({
    setupEditor,
  }) => {
    const { agent, chat } = await setup(
      setupEditor,
      [
        edit("quick", "fast", "A shorter word."),
        edit("jumps", "leaps", "A stronger word."),
        textAnswer("Done."),
        edit("The", "That", "A different start."),
        edit("leaps", "runs", "A simpler word."),
        textAnswer("Done."),
      ],
      { initialContent: words },
    );
    await agent.send(chat, { text: "Improve the words." });
    agent.acceptAll();

    await agent.send(chat, { text: "Improve them again." });

    expect(areaReasons(agent.store.state)).toEqual([
      { id: 1, reasons: ["A different start."] },
      { id: 2, reasons: ["A simpler word."] },
    ]);
  });

  it("gives an area of a later review no reason for a tool call of an earlier review, also if a new chat uses the same ID again", async ({
    setupEditor,
  }) => {
    const sameId = (old: string, text: string, reason: string) =>
      toolCallsAnswer({
        toolName: "editText",
        input: { old, new: text, reason },
        toolCallId: "same",
      });
    const { agent, chat } = await setup(
      setupEditor,
      [sameId("quick", "fast", "A shorter word."), textAnswer("Done.")],
      { initialContent: words },
    );
    await agent.send(chat, { text: "Improve the words." });
    agent.acceptAll();

    // A new chat: its provider gives a tool call the ID of the first chat.
    const model = new MockLanguageModelV4({
      doStream: [
        edit("fast", "rapid", "A better word."),
        sameId("Other text.", "More text.", "A second block."),
        textAnswer("Done."),
      ],
    });
    const second = appChat(agent.target, transportOf(model), {
      tools: markdownToolImplementations,
    });
    await agent.send(second, { text: "Improve them again." });

    expect(areaReasons(agent.store.state)).toEqual([
      { id: 1, reasons: ["A better word."] },
      { id: 2, reasons: ["A second block."] },
    ]);
  });

  it("gives a change of style and a change of an attribute the reason of their tool calls", async ({
    setupEditor,
  }) => {
    const { agent, chat } = await setup(
      setupEditor,
      [
        edit("quick", "**quick**", "An important word."),
        edit("jumps", "leaps", "A stronger word."),
        edit("Other text.", "## Other text.", "A heading."),
        textAnswer("Done."),
      ],
      { initialContent: words },
    );

    await agent.send(chat, { text: "Improve the format." });

    expect(areaReasons(agent.store.state)).toEqual([
      { id: 1, reasons: ["An important word."] },
      { id: 2, reasons: ["A stronger word."] },
      { id: 3, reasons: ["A heading."] },
    ]);
  });
});

describe("DocumentAgentExtension: the reasons of an area that is not text", () => {
  it("gives an area the reasons of the two tool calls that changed the same attribute", async ({
    setupEditor,
  }) => {
    const { agent, chat } = await setup(setupEditor, [
      edit("Second paragraph.", "## Second paragraph.", "A heading."),
      edit("## Second paragraph.", "### Second paragraph.", "A lower level."),
      textAnswer("Done."),
    ]);

    await agent.send(chat, { text: "Improve the format." });

    expect(areaReasons(agent.store.state)).toEqual([
      { id: 1, reasons: ["A heading.", "A lower level."] },
    ]);
  });

  it("gives each of two changes in two cells of a table the reason of its own tool call", async ({
    setupEditor,
  }) => {
    const table: PartialBlock = {
      id: "t",
      type: "table",
      content: {
        type: "tableContent",
        rows: [{ cells: ["Alpha", "Beta"] }, { cells: ["Gamma", "Delta"] }],
      },
    };
    const { agent, chat } = await setup(
      setupEditor,
      [
        edit("Alpha", "First", "A clearer name."),
        edit("Delta", "Last", "A second name."),
        textAnswer("Done."),
      ],
      { initialContent: [table] },
    );

    await agent.send(chat, { text: "Improve the names." });

    expect(areaReasons(agent.store.state)).toEqual([
      { id: 1, reasons: ["A clearer name."] },
      { id: 2, reasons: ["A second name."] },
    ]);
  });
});

describe("DocumentAgentExtension: the selection for the agent", () => {
  it("tells the agent the selection of the user, with the markdown of its block", async ({
    setupEditor,
  }) => {
    const { editor, agent, chat, model } = await setup(setupEditor, [
      textAnswer("Done."),
    ]);
    selectText(editor, "Title");

    await agent.send(chat, { text: "Translate this.", useSelection: true });

    expect(lastRequestTexts(model)[0].split("\n").slice(1)).toEqual([
      'The selected text: "Title"',
      'The markdown of its blocks: "# Title"',
    ]);
  });

  it("tells the agent the selection in the proposal document during a review", async ({
    setupEditor,
  }) => {
    const { editor, agent, chat, model } = await setup(setupEditor, [
      edit("Title", "Up", "A shorter title."),
      textAnswer("Done."),
      textAnswer("Done."),
    ]);
    await agent.send(chat, { text: "Change the title." });
    // The display has the removed "Title" and the inserted "Up".
    selectText(editor, "TitleUp");

    await agent.send(chat, { text: "Translate this.", useSelection: true });

    expect(lastRequestTexts(model)[0].split("\n").slice(1)).toEqual([
      'The selected text: "Up"',
      'The markdown of its blocks: "# Up"',
    ]);
  });
});

describe("DocumentAgentExtension: two chats on one proposal", () => {
  it("reads the document for the agent of a chat again after a different chat changed the proposal", async ({
    setupEditor,
  }) => {
    const { agent, chat, model } = await setup(setupEditor, [
      edit("Title", "New title", "A clearer title."),
      textAnswer("Done."),
      textAnswer("Thank you."),
    ]);
    const other = appChat(
      agent.target,
      transportOf(
        new MockLanguageModelV4({
          doStream: [
            edit("Second paragraph.", "Second text.", "A shorter text."),
            textAnswer("Done."),
          ],
        }),
      ),
      { tools: markdownToolImplementations },
    );
    await agent.send(chat, { text: "Improve the title." });
    await agent.send(other, { text: "Make the end shorter." });

    await agent.send(chat, { text: "Is it better now?" });

    // The request has a read of the editor: the document with the changes
    // of the two chats.
    const call = model.doStreamCalls.at(-1);
    expect(call === undefined ? [] : documentReadTexts(call).at(-1)).toContain(
      "# New title\n\nFirst paragraph.\n\nSecond text.",
    );
  });
});

describe("DocumentAgentExtension with a moved block", () => {
  it("shows a moved block as two areas, each with the reason of the move", async ({
    setupEditor,
  }) => {
    const { editor, agent, chat } = await setup(setupEditor, moveChange());

    await agent.send(chat, { text: "Move the second paragraph." });

    expect(areaReasons(agent.store.state)).toEqual([
      { id: 1, reasons: [MOVE_REASON] },
      { id: 2, reasons: [MOVE_REASON] },
    ]);
    expect(suggestionsOf(editor.prosemirrorState.doc)).toEqual([
      "block insertion 1: Second paragraph.",
      "insertion 1: Second paragraph.",
      "block deletion 2: Second paragraph.",
    ]);
  });

  it("accepts the new place alone: a copy with a new ID stays at the old place, as an open removal with the reason of the move", async ({
    setupEditor,
  }) => {
    const { editor, agent, chat, origin } = await setup(
      setupEditor,
      moveChange(),
    );
    await agent.send(chat, { text: "Move the second paragraph." });

    agent.accept(areasOf(agent.store.state)[0]);

    const copy = agent.mainDocument()[3].id;
    expect(copy).not.toBe("p2");
    expect(idsAndTexts(agent.mainDocument())).toEqual([
      "p2: Second paragraph.",
      "title: Title",
      "p1: First paragraph.",
      `${copy}: Second paragraph.`,
    ]);
    expect(areaReasons(agent.store.state)).toEqual([
      { id: 1, reasons: [MOVE_REASON] },
    ]);
    agent.accept(areasOf(agent.store.state)[0]);
    expect(idsAndTexts(editor.document)).toEqual([
      "p2: Second paragraph.",
      "title: Title",
      "p1: First paragraph.",
    ]);
    // One undo for each accept, also for the new ID.
    editor.undo();
    editor.undo();
    expect(editor.document).toEqual(origin);
  });

  it("rejects the old place alone: the document does not change, and the new place is an open insertion of a copy with a new ID", async ({
    setupEditor,
  }) => {
    const { agent, chat, origin, changes } = await setup(
      setupEditor,
      moveChange(),
    );
    await agent.send(chat, { text: "Move the second paragraph." });

    agent.reject(areasOf(agent.store.state)[1]);

    expect(agent.mainDocument()).toEqual(origin);
    expect(changes()).toBe(0);
    expect(areaReasons(agent.store.state)).toEqual([
      { id: 1, reasons: [MOVE_REASON] },
    ]);
    agent.acceptAll();
    const copy = agent.mainDocument()[0].id;
    expect(copy).not.toBe("p2");
    expect(idsAndTexts(agent.mainDocument())).toEqual([
      `${copy}: Second paragraph.`,
      "title: Title",
      "p1: First paragraph.",
      "p2: Second paragraph.",
    ]);
  });

  it("accepts the old place alone: the block goes, and the new place stays an open insertion of the block with its ID", async ({
    setupEditor,
  }) => {
    const { agent, chat } = await setup(setupEditor, moveChange());
    await agent.send(chat, { text: "Move the second paragraph." });

    agent.accept(areasOf(agent.store.state)[1]);

    expect(idsAndTexts(agent.mainDocument())).toEqual([
      "title: Title",
      "p1: First paragraph.",
    ]);
    expect(areaReasons(agent.store.state)).toEqual([
      { id: 1, reasons: [MOVE_REASON] },
    ]);
    agent.accept(areasOf(agent.store.state)[0]);
    expect(idsAndTexts(agent.mainDocument())).toEqual([
      "p2: Second paragraph.",
      "title: Title",
      "p1: First paragraph.",
    ]);
  });

  it("rejects the new place alone: the block stays, and the old place stays an open removal", async ({
    setupEditor,
  }) => {
    const { agent, chat, origin } = await setup(setupEditor, moveChange());
    await agent.send(chat, { text: "Move the second paragraph." });

    agent.reject(areasOf(agent.store.state)[0]);

    expect(agent.mainDocument()).toEqual(origin);
    expect(areaReasons(agent.store.state)).toEqual([
      { id: 1, reasons: [MOVE_REASON] },
    ]);
    agent.accept(areasOf(agent.store.state)[0]);
    expect(idsAndTexts(agent.mainDocument())).toEqual([
      "title: Title",
      "p1: First paragraph.",
    ]);
  });

  it("continues the review with a request after an accept of one place: the open removal of the copy stays", async ({
    setupEditor,
  }) => {
    const { agent, chat } = await setup(setupEditor, [
      ...moveChange(),
      edit("Title", "New title", "A clearer title."),
      textAnswer("Done."),
    ]);
    await agent.send(chat, { text: "Move the second paragraph." });
    agent.accept(areasOf(agent.store.state)[0]);

    await agent.send(chat, { text: "Change the title." });

    expect(chat.status).toBe("ready");
    expect(areaReasons(agent.store.state)).toEqual([
      { id: 1, reasons: ["A clearer title."] },
      { id: 2, reasons: [MOVE_REASON] },
    ]);
    agent.acceptAll();
    expect(idsAndTexts(agent.mainDocument())).toEqual([
      "p2: Second paragraph.",
      "title: New title",
      "p1: First paragraph.",
    ]);
  });

  it("gives a copy that stays in the document only the reasons of its own changes in a later review", async ({
    setupEditor,
  }) => {
    const { agent, chat } = await setup(setupEditor, [
      ...moveChange(),
      toolCallsAnswer({
        toolName: "writeDocument",
        input: {
          markdown:
            "The moved paragraph.\n\n# Title\n\nFirst paragraph.\n\nSecond paragraph.\n",
          reason: "A change of the moved block.",
        },
      }),
      edit("Second paragraph.", "The copy.", "A change of the copy."),
      textAnswer("Done."),
    ]);
    await agent.send(chat, { text: "Move the second paragraph." });
    // The new place is accepted, and the removal at the old place is
    // rejected: the document keeps the copy, and the review ends.
    agent.accept(areasOf(agent.store.state)[0]);
    agent.reject(areasOf(agent.store.state)[0]);
    expect(agent.store.state.status).toBe("idle");

    await agent.send(chat, { text: "Change the two paragraphs." });

    expect(areaReasons(agent.store.state)).toEqual([
      { id: 1, reasons: ["A change of the moved block."] },
      { id: 2, reasons: ["A change of the copy."] },
    ]);
  });
});

/** The reason of the move of `moveChange`. */
const MOVE_REASON = "The second paragraph first.";

/**
 * A model that moves the second paragraph of the test document to the
 * start, then answers: area 1 is the new place, area 2 the old place.
 */
function moveChange() {
  return [
    toolCallsAnswer({
      toolName: "writeDocument",
      input: {
        markdown: "Second paragraph.\n\n# Title\n\nFirst paragraph.\n",
        reason: MOVE_REASON,
      },
    }),
    textAnswer("Done."),
  ];
}

/** The ID and the text of each block. */
function idsAndTexts(blocks: readonly { id: string; content?: unknown }[]) {
  return blocks.map((block) => `${block.id}: ${textsOf([block])[0]}`);
}

/** A centered red paragraph: markdown does not show its props. */
const centeredLine: PartialBlock[] = [
  {
    id: "p",
    type: "paragraph",
    props: { textAlignment: "center", textColor: "red" },
    content: "A line.",
  },
];

/** A model that makes the line of `centeredLine` a heading. */
function headingChange() {
  return [edit("A line.", "### A line.", "A heading."), textAnswer("Done.")];
}

/**
 * A mounted editor with the document agent and a store for its proposal
 * (`kept` gives the proposal of the store), and a chat with a model that
 * gives the answers.
 */
async function reviewerWithKeptProposal(
  setupEditor: SetupEditor,
  initialContent: PartialBlock[],
  answers: ReturnType<typeof textAnswer>[],
  kept?: KeptProposal,
) {
  const store = appStore(kept);
  const { editor } = await setupEditor({
    mountType: "dom",
    initialContent,
    trailingBlock: false,
    extensions: [DocumentAgentExtension(store.options)],
  });
  return { ...reviewerOf(editor, answers), kept: store.kept };
}

/**
 * A mounted editor with the document agent, and a chat with a model that
 * gives the answers. `options`: the store of the app, if it has one.
 */
async function reviewerWithStore(
  setupEditor: SetupEditor,
  initialContent: PartialBlock[],
  answers: ReturnType<typeof textAnswer>[],
  options?: ProposalOptions,
) {
  const { editor } = await setupEditor({
    mountType: "dom",
    initialContent,
    trailingBlock: false,
    extensions: [
      DocumentAgentExtension({
        ...options,
        toolkit: markdownToolkitImplementation,
      }),
    ],
  });
  return reviewerOf(editor, answers);
}

/** For a store that must have a proposal. */
function fail(): never {
  throw new Error("The store has no proposal");
}

/** The state of each tool call in the messages of a chat. */
function toolCallStates(messages: readonly UIMessage[]): string[] {
  return messages.flatMap(({ parts }) =>
    parts.flatMap((part) => (isToolUIPart(part) ? [part.state] : [])),
  );
}

// The proposal that an app keeps for a document: a review continues after
// a reload of the page, an editor opens a review that a run without an
// editor made, and the reviews of one document are in one log.

describe("a review of a kept proposal", () => {
  const reviewer = reviewerWithStore;

  it("continues after a reload: the same display, areas and reasons, and a request continues the changes", async ({
    setupEditor,
  }) => {
    const before = appStore();
    const first = await reviewer(
      setupEditor,
      testDocument,
      threeChanges(),
      before.options,
    );
    await first.agent.send(first.chat, { text: "Improve the text." });

    // The reload: a new editor with the saved document and the kept proposal.
    const after = appStore(before.kept());
    const second = await reviewer(
      setupEditor,
      saved(first.agent.mainDocument()),
      [edit("New title", "Newest title", "Even clearer."), textAnswer("Done.")],
      after.options,
    );

    // The extension continued the kept review when the editor got its
    // document: the app called nothing.
    expect(second.agent.store.state.status).toBe("reviewing");
    expect(displayOf(second)).toEqual(displayOf(first));
    expect(second.editor.isEditable).toBe(false);
    await second.agent.send(second.chat, { text: "Improve it more." });
    second.agent.acceptAll();
    expect(textsOf(second.editor.document)).toEqual([
      "Newest title",
      "First text.",
      "Second text.",
    ]);
  });

  it("continues after a reload that follows an accept and a reject: the kept proposal expects the document with the accepted area", async ({
    setupEditor,
  }) => {
    const before = appStore();
    const first = await reviewer(
      setupEditor,
      testDocument,
      threeChanges(),
      before.options,
    );
    await first.agent.send(first.chat, { text: "Improve the text." });
    first.agent.accept(areasOf(first)[0]);
    first.agent.reject(areasOf(first)[0]);
    const document = first.agent.mainDocument();
    expect(textsOf(document)).toEqual([
      "New title",
      "First paragraph.",
      "Second paragraph.",
    ]);

    const second = await reviewer(
      setupEditor,
      saved(document),
      [],
      appStore(before.kept()).options,
    );

    expect(displayOf(second)).toEqual(displayOf(first));
    second.agent.acceptAll();
    expect(textsOf(second.editor.document)).toEqual([
      "New title",
      "First paragraph.",
      "Second text.",
    ]);
  });

  it("opens in an editor after a run without an editor made it, with its reasons", async ({
    setupEditor,
  }) => {
    // The run of a server: a document with no view, and a chat whose tool
    // calls write to a proposal. The run keeps only the proposal.
    const { editor: server } = await setupEditor({
      initialContent: testDocument,
      trailingBlock: false,
    });
    let proposal: Proposal = createProposal(server.document);
    const target = createProposalTarget({
      editor: createProposalEditor(server.schema, proposal),
      onEntry: (entry) => {
        proposal = withEntry(proposal, entry);
      },
    });
    const model = new MockLanguageModelV4({ doStream: threeChanges() });
    const chat = appChat(target, transportOf(model), {
      tools: markdownToolImplementations,
    });
    await sendMessageWithDocument(
      chat,
      { text: "Improve the text." },
      { toolkit: markdownToolkitImplementation, target },
    );
    // The server knows that the document has open changes, with no editor.
    expect(hasOpenChanges(proposal)).toBe(true);

    // Later, an editor with the same document opens the review.
    const later = await reviewer(
      setupEditor,
      saved(server.document),
      [],
      appStore({ proposal }).options,
    );

    expect(areaReasons(later)).toEqual([
      { id: 1, reasons: ["A clearer title."] },
      { id: 2, reasons: ["A shorter first text."] },
      { id: 3, reasons: ["A shorter text."] },
    ]);
    later.agent.reject(areasOf(later)[0]);
    later.agent.acceptAll();
    expect(textsOf(later.editor.document)).toEqual([
      "Title",
      "First text.",
      "Second text.",
    ]);
  });

  it("has the reasons of each area after a reload: of two changes in one block, and of a copy of a moved block", async ({
    setupEditor,
  }) => {
    const words: PartialBlock[] = [
      { id: "p", type: "paragraph", content: "The quick fox jumps." },
      { id: "q", type: "paragraph", content: "Other text." },
    ];
    const before = appStore();
    const first = await reviewer(
      setupEditor,
      words,
      [
        edit("quick", "fast", "A shorter word."),
        edit("jumps", "leaps", "A stronger word."),
        toolCallsAnswer({
          toolName: "writeDocument",
          input: {
            markdown: "Other text.\n\nThe fast fox leaps.\n",
            reason: "A better order.",
          },
        }),
        textAnswer("Done."),
      ],
      before.options,
    );
    await first.agent.send(first.chat, { text: "Improve the text." });
    // The user accepts one place of the moved block: the other place has a
    // copy of the block.
    first.agent.accept(areasOf(first)[0]);
    const reasons = areasOf(first).map((area) => area.reasons);
    expect(reasons.flat()).toContain("A better order.");

    const second = await reviewer(
      setupEditor,
      saved(first.agent.mainDocument()),
      [],
      appStore(before.kept()).options,
    );

    expect(areasOf(second).map((area) => area.reasons)).toEqual(reasons);
    expect(displayOf(second)).toEqual(displayOf(first));
  });

  it("throws on a different document: the app saved only one of the two values, or changed the document past the editor", async ({
    setupEditor,
  }) => {
    const before = appStore();
    const first = await reviewer(
      setupEditor,
      testDocument,
      threeChanges(),
      before.options,
    );
    await first.agent.send(first.chat, { text: "Improve the text." });
    const after = appStore(before.kept());

    await expect(
      reviewer(
        setupEditor,
        [
          ...saved(first.agent.mainDocument()).slice(0, 2),
          { id: "new", type: "paragraph", content: "A change of the user." },
        ],
        [],
        after.options,
      ),
    ).rejects.toThrow(
      "The document of the editor is not the document of the kept proposal",
    );

    // The kept proposal is as it was: nothing dropped its changes.
    expect(after.saves).toEqual([]);
  });

  it("continues after a change of the schema that gives a block a new prop with a default: the two documents get the default", async ({
    setupEditor,
  }) => {
    const before = appStore();
    const { editor: first } = await setupEditor({
      mountType: "dom",
      schema: noteSchema(false),
      initialContent: [
        { id: "title", type: "heading", content: "Title" },
        { id: "note", type: "note", content: "A note." },
      ],
      trailingBlock: false,
      extensions: [DocumentAgentExtension(before.options)],
    });
    const review = reviewerOf(first, [
      edit("Title", "New title", "A clearer title."),
      textAnswer("Done."),
    ]);
    await review.agent.send(review.chat, { text: "Change the title." });

    // A later version of the app: the block `note` has a new prop.
    const { editor: second } = await setupEditor({
      mountType: "dom",
      schema: noteSchema(true),
      initialContent: saved(review.agent.mainDocument()),
      trailingBlock: false,
      extensions: [DocumentAgentExtension(appStore(before.kept()).options)],
    });

    // The check compares the loaded document with the fork point, and the
    // editor makes each of the two with the schema of the new version.
    expect(second.getBlock("note")?.props).toEqual({ tone: "info" });
    expect(areaReasons(reviewerOf(second, []))).toEqual([
      { id: 1, reasons: ["A clearer title."] },
    ]);
  });

  it("continues one time, also when React mounts the editor two times", async ({
    setupEditor,
  }) => {
    const before = appStore();
    const first = await reviewer(
      setupEditor,
      testDocument,
      threeChanges(),
      before.options,
    );
    await first.agent.send(first.chat, { text: "Improve the text." });
    const after = appStore(before.kept());

    // The default fixture renders the view in the strict mode of React: it
    // mounts the view, unmounts it, and mounts it again.
    const { editor } = await setupEditor({
      initialContent: saved(first.agent.mainDocument()),
      trailingBlock: false,
      extensions: [DocumentAgentExtension(after.options)],
    });
    const second = reviewerOf(editor, []);

    expect(second.agent.store.state.status).toBe("reviewing");
    expect(displayOf(second)).toEqual(displayOf(first));
    expect(after.saves).toEqual([]);
  });

  it("starts no review for a kept proposal with no open change", async ({
    setupEditor,
  }) => {
    const before = appStore();
    const first = await reviewer(
      setupEditor,
      testDocument,
      threeChanges(),
      before.options,
    );
    await first.agent.send(first.chat, { text: "Improve the text." });
    first.agent.rejectAll();
    const after = appStore(before.kept());

    const second = await reviewer(
      setupEditor,
      saved(first.agent.mainDocument()),
      [],
      after.options,
    );

    expect(second.agent.store.state).toEqual({ status: "idle" });
    expect(second.editor.isEditable).toBe(true);
    expect(after.saves).toEqual([]);
  });
});

describe("the proposal that an app keeps", () => {
  const reviewer = reviewerWithStore;

  it("goes to the store after each entry, and stays there after the end of a review", async ({
    setupEditor,
  }) => {
    const { options, kept, saves } = appStore();
    const first = await reviewer(
      setupEditor,
      testDocument,
      threeChanges(),
      options,
    );

    await first.agent.send(first.chat, { text: "Improve the text." });
    first.agent.accept(areasOf(first)[0]);
    first.agent.reject(areasOf(first)[0]);
    expect(typesOf(kept())).toEqual(saves);
    expect(hasOpenChanges(kept()?.proposal ?? fail())).toBe(true);
    first.agent.acceptAll();

    expect(saves).toEqual([
      "tool-call",
      "tool-call",
      "tool-call",
      "accept",
      "reject",
      "accept",
      "review-end",
    ]);
    expect(typesOf(kept())).toEqual(saves);
    expect(hasOpenChanges(kept()?.proposal ?? fail())).toBe(false);
  });

  it("gives the output of a tool call only after the save of its entry ended: the agent does not continue on a change that the store does not have", async ({
    setupEditor,
  }) => {
    /** Ends the save that the store started. */
    let endSave = () => {};
    const saves: string[] = [];
    const options: ProposalOptions = {
      saveProposal(next) {
        saves.push(typesOf(next).at(-1) ?? "none");
        return new Promise<void>((resolve) => {
          endSave = () => resolve();
        });
      },
    };
    const { agent, chat, model } = await reviewer(
      setupEditor,
      testDocument,
      [edit("Title", "New title", "A clearer title."), textAnswer("Done.")],
      options,
    );

    const run = agent.send(chat, { text: "Change the title." });
    await vi.waitFor(() => expect(saves).toEqual(["tool-call"]));

    expect(toolCallStates(chat.messages)).toEqual(["input-available"]);
    expect(model.doStreamCalls).toHaveLength(1);

    endSave();
    await run;

    expect(toolCallStates(chat.messages)).toEqual(["output-available"]);
    expect(model.doStreamCalls).toHaveLength(2);
  });

  it("gives the agent the document after its own change, also when the user rejects all during the save", async ({
    setupEditor,
  }) => {
    /** The ends of the saves that the store started. */
    const ends: (() => void)[] = [];
    const saves: string[] = [];
    const options: ProposalOptions = {
      saveProposal(next) {
        saves.push(typesOf(next).at(-1) ?? "none");
        return new Promise<void>((resolve) => ends.push(resolve));
      },
    };
    const { agent, chat } = await reviewer(
      setupEditor,
      testDocument,
      [edit("Title", "New title", "A clearer title."), textAnswer("Done.")],
      options,
    );
    const run = agent.send(chat, { text: "Change the title." });
    await vi.waitFor(() => expect(saves).toEqual(["tool-call"]));

    // A click on "Reject all" while the change of the agent saves.
    expect(agent.rejectAll()).toEqual({});
    for (const end of ends) {
      end();
    }
    await run;

    // The output has the hash of the document with the change: the next
    // change of the agent then sees that the document changed.
    expect(documentHashes(chat.messages)).toEqual([
      hashText("# New title\n\nFirst paragraph.\n\nSecond paragraph.\n"),
    ]);
    expect(agent.store.state).toEqual({ status: "idle" });
  });

  it("writes no entry and opens no review for a run with no change", async ({
    setupEditor,
  }) => {
    const { options, saves } = appStore();
    const { editor, agent, chat } = await reviewer(
      setupEditor,
      testDocument,
      [
        toolCallsAnswer({ toolName: "readDocument", input: {} }),
        textAnswer("The document has three blocks."),
      ],
      options,
    );

    await agent.send(chat, { text: "How many blocks has it?" });

    expect(saves).toEqual([]);
    expect(agent.store.state).toEqual({ status: "idle" });
    expect(editor.isEditable).toBe(true);
  });

  it("has no review to continue without a store, and after the end of a review", async ({
    setupEditor,
  }) => {
    const without = await reviewer(setupEditor, testDocument, threeChanges());
    await without.agent.send(without.chat, { text: "Improve the text." });
    without.agent.rejectAll();
    expect(without.agent.store.state).toEqual({ status: "idle" });

    const ended = appStore();
    const first = await reviewer(
      setupEditor,
      testDocument,
      threeChanges(),
      ended.options,
    );
    await first.agent.send(first.chat, { text: "Improve the text." });
    first.agent.rejectAll();
    expect(typesOf(ended.kept()).slice(-2)).toEqual(["reject", "review-end"]);
    const second = await reviewer(
      setupEditor,
      testDocument,
      [],
      appStore(ended.kept()).options,
    );
    expect(second.agent.store.state).toEqual({ status: "idle" });
    expect(second.editor.isEditable).toBe(true);
  });

  it("is one log for the document: a review after a reload adds to it, with the change of the user between the two reviews", async ({
    setupEditor,
  }) => {
    const before = appStore();
    const first = await reviewer(
      setupEditor,
      testDocument,
      threeChanges(),
      before.options,
    );
    await first.agent.send(first.chat, { text: "Improve the text." });
    first.agent.acceptAll();

    // The reload: no review is open. The user changes the document, and
    // then sends a request.
    const after = appStore(before.kept());
    const second = await reviewer(
      setupEditor,
      saved(first.agent.mainDocument()),
      [edit("Second text.", "Last text.", "A new end."), textAnswer("Done.")],
      after.options,
    );
    second.editor.updateBlock("p1", { content: "An edit of the user." });
    await second.agent.send(second.chat, { text: "Change the end." });

    expect(typesOf(after.kept())).toEqual([
      "tool-call",
      "tool-call",
      "tool-call",
      "accept",
      "review-end",
      "outside-change",
      "tool-call",
    ]);
    // A second reload: the kept proposal has the edit of the user, and the
    // area has only the reason of the open review.
    const third = await reviewer(
      setupEditor,
      saved(second.agent.mainDocument()),
      [],
      appStore(after.kept()).options,
    );
    expect(third.agent.store.state.status).toBe("reviewing");
    expect(displayOf(third)).toEqual(displayOf(second));
    expect(areaReasons(third)).toEqual([{ id: 1, reasons: ["A new end."] }]);
    third.agent.acceptAll();
    expect(textsOf(third.editor.document)).toEqual([
      "New title",
      "An edit of the user.",
      "Last text.",
    ]);
  });
});

describe("a new start number of a numbered list", () => {
  // A change of the start number of a numbered list. The prop
  // `start` of a numbered list item has no default value: it is not in the
  // props of a list that starts at 1. Markdown sets it if a list starts at a
  // different number ("5. First step").

  const numbered: PartialBlock[] = [
    { id: "n1", type: "numberedListItem", content: "First step" },
    { id: "n2", type: "numberedListItem", content: "Second step" },
    { id: "p", type: "paragraph", content: "End." },
  ];

  /** A tool call that makes the list start at 5. */
  function newStart() {
    return toolCallsAnswer({
      toolName: "writeDocument",
      input: {
        markdown: "5. First step\n6. Second step\n\nEnd.\n",
        reason: "Continue the numbers.",
      },
    });
  }

  async function reviewer(
    setupEditor: SetupEditor,
    answers: ReturnType<typeof textAnswer>[],
    options?: ProposalOptions,
    initialContent: PartialBlock[] = numbered,
  ) {
    const { editor } = await setupEditor({
      mountType: "dom",
      initialContent,
      trailingBlock: false,
      extensions: [
        DocumentAgentExtension({
          ...options,
          toolkit: markdownToolkitImplementation,
        }),
      ],
    });
    return reviewerOf(editor, answers);
  }

  it("gives the document without the change during the review: mainDocument() is the document as it was", async ({
    setupEditor,
  }) => {
    const review = await reviewer(setupEditor, [
      newStart(),
      textAnswer("Done."),
    ]);
    const origin = review.editor.document;
    await review.agent.send(review.chat, { text: "Continue the numbers." });

    expect(review.agent.mainDocument()).toEqual(origin);
  });

  it("gives the document of the editor as mainDocument() when no review is open", async ({
    setupEditor,
  }) => {
    const review = await reviewer(setupEditor, []);

    expect(review.agent.mainDocument()).toEqual(review.editor.document);
  });

  it("rejects all: the document is as it was", async ({ setupEditor }) => {
    const review = await reviewer(setupEditor, [
      newStart(),
      textAnswer("Done."),
    ]);
    const origin = review.editor.document;
    await review.agent.send(review.chat, { text: "Continue the numbers." });

    review.agent.rejectAll();

    expect(review.editor.document).toEqual(origin);
  });

  it("accepts all: the list starts at 5", async ({ setupEditor }) => {
    const review = await reviewer(setupEditor, [
      newStart(),
      textAnswer("Done."),
    ]);
    await review.agent.send(review.chat, { text: "Continue the numbers." });

    expect(() => review.agent.acceptAll()).not.toThrow();
    expect(review.editor.document[0].props).toEqual(
      expect.objectContaining({ start: 5 }),
    );
  });

  it("accepts the area: the list starts at 5", async ({ setupEditor }) => {
    const review = await reviewer(setupEditor, [
      newStart(),
      textAnswer("Done."),
    ]);
    await review.agent.send(review.chat, { text: "Continue the numbers." });

    expect(() => review.agent.accept(areasOf(review)[0])).not.toThrow();
    expect(review.editor.document[0].props).toEqual(
      expect.objectContaining({ start: 5 }),
    );
  });

  it("applies a second tool call of the run after it", async ({
    setupEditor,
  }) => {
    const review = await reviewer(setupEditor, [
      newStart(),
      edit("End.", "The end.", "A clearer end."),
      textAnswer("Done."),
    ]);
    await review.agent.send(review.chat, { text: "Continue the numbers." });

    expect(review.chat.status).toBe("ready");
    expect(review.chat.error).toBeUndefined();
    expect(areasOf(review).flatMap((area) => area.reasons)).toEqual([
      "Continue the numbers.",
      "A clearer end.",
    ]);
  });

  it("continues after a reload: the saved document opens the kept review", async ({
    setupEditor,
  }) => {
    const before = appStore();
    const first = await reviewer(
      setupEditor,
      [newStart(), textAnswer("Done.")],
      before.options,
    );
    await first.agent.send(first.chat, { text: "Continue the numbers." });

    const second = await reviewer(
      setupEditor,
      [],
      appStore(before.kept()).options,
      saved(first.agent.mainDocument()),
    );

    expect(second.agent.store.state.status).toBe("reviewing");
    expect(displayOf(second)).toEqual(displayOf(first));
  });
});

describe("the agent removes the start number of a numbered list", () => {
  const reviewer = reviewerWithKeptProposal;

  // The agent removes a prop that has no default value: a numbered
  // list that starts at 5 becomes a list that starts at 1 (the prop `start`
  // goes away). The operation of the lens is an update with
  // `props: { start: undefined }`. The kept proposal is JSON, and JSON has no
  // `undefined`.

  const numbered: PartialBlock[] = [
    {
      id: "n1",
      type: "numberedListItem",
      props: { start: 5 },
      content: "First step",
    },
    { id: "n2", type: "numberedListItem", content: "Second step" },
    { id: "p", type: "paragraph", content: "End." },
  ];

  function startAtOne() {
    return toolCallsAnswer({
      toolName: "writeDocument",
      input: {
        markdown: "1. First step\n2. Second step\n\nEnd.\n",
        reason: "Start at one.",
      },
    });
  }

  it("gives the same proposal document from the kept proposal after JSON", async ({
    setupEditor,
  }) => {
    const review = await reviewer(setupEditor, numbered, [
      startAtOne(),
      textAnswer("Done."),
    ]);
    await review.agent.send(review.chat, { text: "Start at one." });
    const kept = review.kept();
    if (kept === undefined) {
      throw new Error("The store has no proposal");
    }

    const fromJson = JSON.parse(JSON.stringify(kept)) as KeptProposal;

    expect(
      createProposalEditor(review.editor.schema, fromJson.proposal).document,
    ).toEqual(
      createProposalEditor(review.editor.schema, kept.proposal).document,
    );
  });

  it("continues after a reload: the change shows, with its area", async ({
    setupEditor,
  }) => {
    const first = await reviewer(setupEditor, numbered, [
      startAtOne(),
      textAnswer("Done."),
    ]);
    await first.agent.send(first.chat, { text: "Start at one." });
    const kept = first.kept();
    expect(hasOpenChanges(kept?.proposal ?? fail())).toBe(true);

    const second = await reviewer(
      setupEditor,
      saved(first.agent.mainDocument()),
      [],
      kept,
    );

    expect(second.agent.store.state.status).toBe("reviewing");
    expect(displayOf(second)).toEqual(displayOf(first));
  });

  it("accepts the area: the review ends, and the list has no start number", async ({
    setupEditor,
  }) => {
    const review = await reviewer(setupEditor, numbered, [
      startAtOne(),
      textAnswer("Done."),
    ]);
    await review.agent.send(review.chat, { text: "Start at one." });

    review.agent.accept(areasOf(review)[0]);

    expect(review.agent.store.state).toEqual({ status: "idle" });
    expect(review.editor.document[0].props).not.toHaveProperty("start");
  });
});

// The agent changes a paragraph into a table, or a table into text. The
// lens keeps the ID of the block: it is a change of the type of the block,
// and the content of the two types is of a different kind (inline content
// and table content). In the proposal, the block gets a new ID (see
// `applyToolCall`): the display shows a removed block and a new block.

const withParagraph: PartialBlock[] = [
  { id: "p1", type: "paragraph", content: "Intro text." },
  { id: "p2", type: "paragraph", content: "End text." },
];

const withTable: PartialBlock[] = [
  { id: "p1", type: "paragraph", content: "Intro text." },
  {
    id: "t1",
    type: "table",
    content: {
      type: "tableContent",
      rows: [{ cells: ["Name", "Value"] }, { cells: ["alpha", "one"] }],
    },
  },
];

/** The paragraph "End text." becomes a table. */
function paragraphToTable() {
  return toolCallsAnswer({
    toolName: "writeDocument",
    input: {
      markdown: "Intro text.\n\n| End | text. |\n| --- | --- |\n| a | b |\n",
      reason: "A table.",
    },
  });
}

/** The table becomes a list. */
function tableToList() {
  return toolCallsAnswer({
    toolName: "writeDocument",
    input: {
      markdown: "Intro text.\n\n* Name Value\n* alpha one\n",
      reason: "A list.",
    },
  });
}

describe("a paragraph that the agent changes into a table", () => {
  const reviewer = reviewerWithKeptProposal;

  it("accepts the area: the review ends, and the document is the proposal document", async ({
    setupEditor,
  }) => {
    const review = await reviewer(setupEditor, withParagraph, [
      paragraphToTable(),
      textAnswer("Done."),
    ]);
    await review.agent.send(review.chat, { text: "Make a table." });
    expect(areasOf(review)).toHaveLength(1);
    const proposal = createProposalEditor(
      review.editor.schema,
      review.kept()?.proposal ?? fail(),
    ).document;

    review.agent.accept(areasOf(review)[0]);

    expect(review.agent.store.state).toEqual({ status: "idle" });
    expect(review.editor.document).toEqual(proposal);
  });

  it("shows the same display after a reload", async ({ setupEditor }) => {
    const first = await reviewer(setupEditor, withParagraph, [
      paragraphToTable(),
      textAnswer("Done."),
    ]);
    await first.agent.send(first.chat, { text: "Make a table." });

    const second = await reviewer(
      setupEditor,
      saved(first.agent.mainDocument()),
      [],
      first.kept(),
    );
    expect(second.agent.store.state.status).toBe("reviewing");

    expect(second.editor.prosemirrorState.doc.toJSON()).toEqual(
      first.editor.prosemirrorState.doc.toJSON(),
    );
  });
});

describe("a table that the agent changes into a list", () => {
  const reviewer = reviewerWithKeptProposal;

  it("accepts the area: the review ends, and the document is the proposal document", async ({
    setupEditor,
  }) => {
    const review = await reviewer(setupEditor, withTable, [
      tableToList(),
      textAnswer("Done."),
    ]);
    await review.agent.send(review.chat, { text: "Make a list." });
    expect(areasOf(review)).toHaveLength(1);
    const proposal = createProposalEditor(
      review.editor.schema,
      review.kept()?.proposal ?? fail(),
    ).document;

    review.agent.accept(areasOf(review)[0]);

    expect(review.agent.store.state).toEqual({ status: "idle" });
    expect(review.editor.document).toEqual(proposal);
  });

  it("shows the same display after a reload", async ({ setupEditor }) => {
    const first = await reviewer(setupEditor, withTable, [
      tableToList(),
      textAnswer("Done."),
    ]);
    await first.agent.send(first.chat, { text: "Make a list." });

    const second = await reviewer(
      setupEditor,
      saved(first.agent.mainDocument()),
      [],
      first.kept(),
    );
    expect(second.agent.store.state.status).toBe("reviewing");

    expect(second.editor.prosemirrorState.doc.toJSON()).toEqual(
      first.editor.prosemirrorState.doc.toJSON(),
    );
  });
});

describe("a new column, a removed column, a new row and a removed row of a table", () => {
  // The display of a new or a removed column has the removed rows with the
  // old number of cells, and the new rows with the new number of cells. The
  // table plugin of the editor must not add cells to the short rows (see
  // `displayTablesPlugin`).

  const team = [
    ["Name", "Age", "City"],
    ["Ann", "30", "Oslo"],
    ["Bob", "40", "Rome"],
  ];

  /** The rows of the table after each change of the agent. */
  const changes: [string, string[][]][] = [
    [
      "a new column at the end",
      [
        ["Name", "Age", "City", "Role"],
        ["Ann", "30", "Oslo", "Designer"],
        ["Bob", "40", "Rome", "Designer"],
      ],
    ],
    [
      "a new column at the start",
      [
        ["Number", "Name", "Age", "City"],
        ["1", "Ann", "30", "Oslo"],
        ["2", "Bob", "40", "Rome"],
      ],
    ],
    [
      "a new column in the middle",
      [
        ["Name", "Role", "Age", "City"],
        ["Ann", "Designer", "30", "Oslo"],
        ["Bob", "Designer", "40", "Rome"],
      ],
    ],
    [
      "a removed column",
      [
        ["Name", "City"],
        ["Ann", "Oslo"],
        ["Bob", "Rome"],
      ],
    ],
    ["a new row", [...team, ["Cid", "50", "Paris"]]],
    ["a removed row", team.slice(0, 2)],
  ];

  /** A heading and a table with a header row. */
  function teamDocument(rows: string[][]): PartialBlock[] {
    return [
      { id: "title", type: "heading", content: "Team" },
      {
        id: "table",
        type: "table",
        content: {
          type: "tableContent",
          headerRows: 1,
          rows: rows.map((cells) => ({ cells })),
        },
      },
    ];
  }

  /** A model that writes the document with the rows in its table. */
  function tableChange(rows: string[][]) {
    const [header, ...body] = rows.map((cells) => `| ${cells.join(" | ")} |`);
    const line = `| ${rows[0].map(() => "---").join(" | ")} |`;
    return [
      toolCallsAnswer({
        toolName: "writeDocument",
        input: {
          markdown: ["# Team", "", header, line, ...body, ""].join("\n"),
          reason: "A change of the table.",
        },
      }),
      textAnswer("Done."),
    ];
  }

  /**
   * The open review of the change of the agent: the document before the
   * request, and the proposal document.
   */
  async function reviewOf(setupEditor: SetupEditor, rows: string[][]) {
    const review = await reviewerWithKeptProposal(
      setupEditor,
      teamDocument(team),
      tableChange(rows),
    );
    const origin = review.editor.document;
    await review.agent.send(review.chat, { text: "Change the table." });
    const proposal = createProposalEditor(
      review.editor.schema,
      review.kept()?.proposal ?? fail(),
    ).document;
    expect(rowsOf(proposal)).toEqual(rows);
    return { ...review, origin, proposal };
  }

  for (const [name, rows] of changes) {
    it(`accepts all for ${name}: the document is the proposal document, and the editor is editable`, async ({
      setupEditor,
    }) => {
      const review = await reviewOf(setupEditor, rows);

      review.agent.acceptAll();

      expect(review.editor.document).toEqual(review.proposal);
      expect(review.agent.store.state).toEqual({ status: "idle" });
      expect(review.editor.isEditable).toBe(true);
    });

    it(`rejects all for ${name}: the document is the document before the request`, async ({
      setupEditor,
    }) => {
      const review = await reviewOf(setupEditor, rows);

      review.agent.rejectAll();

      expect(review.editor.document).toEqual(review.origin);
      expect(review.agent.store.state).toEqual({ status: "idle" });
      expect(review.editor.isEditable).toBe(true);
    });

    it(`accepts the one area for ${name}: the document is the proposal document`, async ({
      setupEditor,
    }) => {
      const review = await reviewOf(setupEditor, rows);
      const [area, ...others] = areasOf(review);
      expect(others).toEqual([]);

      review.agent.accept(area);

      expect(review.editor.document).toEqual(review.proposal);
      expect(review.agent.store.state).toEqual({ status: "idle" });
    });

    it(`rejects the one area for ${name}: the document is the document before the request`, async ({
      setupEditor,
    }) => {
      const review = await reviewOf(setupEditor, rows);
      const [area, ...others] = areasOf(review);
      expect(others).toEqual([]);

      review.agent.reject(area);

      expect(review.editor.document).toEqual(review.origin);
      expect(review.agent.store.state).toEqual({ status: "idle" });
    });
  }
});

describe("a moved list item, and a child block that leaves it", () => {
  // The agent moves a list item with its child blocks, and in the
  // same change takes one child block out of the item (it is a list item of
  // its own after the item). The display shows the old place as one removal
  // of the item with both child blocks, and the new place as an insertion of
  // the item with one child block, and of the other child block.

  const list: PartialBlock[] = [
    {
      id: "item",
      type: "bulletListItem",
      content: "Bullet one",
      children: [
        { id: "child1", type: "bulletListItem", content: "Child one" },
        { id: "child2", type: "bulletListItem", content: "Child two" },
      ],
    },
    { id: "m1", type: "paragraph", content: "First text." },
    { id: "m2", type: "paragraph", content: "Second text." },
    { id: "m3", type: "paragraph", content: "Third text." },
  ];

  /** The item goes to the end, and "Child two" is no longer a child block. */
  function moveAndUnnest() {
    return toolCallsAnswer({
      toolName: "writeDocument",
      input: {
        markdown:
          "First text.\n\nSecond text.\n\nThird text.\n\n* Bullet one\n  * Child one\n* Child two\n",
        reason: "The list at the end.",
      },
    });
  }

  async function reviewer(setupEditor: SetupEditor) {
    const store = appStore();
    const { editor } = await setupEditor({
      mountType: "dom",
      initialContent: list,
      trailingBlock: false,
      extensions: [DocumentAgentExtension(store.options)],
    });
    const review = reviewerOf(editor, [moveAndUnnest(), textAnswer("Done.")]);
    await review.agent.send(review.chat, { text: "Move the list." });
    return { ...review, kept: store.kept };
  }

  it("shows the old place and the new place as two areas", async ({
    setupEditor,
  }) => {
    const review = await reviewer(setupEditor);

    expect(areasOf(review)).toHaveLength(2);
    expect(suggestionsOf(review.editor.prosemirrorState.doc)).toEqual([
      "block deletion 1: Bullet oneChild oneChild two",
      "block insertion 2: Bullet oneChild one",
      "insertion 2: Bullet one",
      "insertion 2: Child one",
      "block insertion 2: Child two",
      "insertion 2: Child two",
    ]);
  });

  it("rejects the old place: no error, the document does not change, and the new place stays open", async ({
    setupEditor,
  }) => {
    const review = await reviewer(setupEditor);
    const origin = review.agent.mainDocument();

    expect(() => review.agent.reject(areasOf(review)[0])).not.toThrow();

    expect(review.agent.mainDocument()).toEqual(origin);
    expect(areasOf(review)).toHaveLength(1);
  });

  it("rejects each area, the old place first: the document is as it was", async ({
    setupEditor,
  }) => {
    const review = await reviewer(setupEditor);
    const origin = review.agent.mainDocument();

    review.agent.reject(areasOf(review)[0]);
    review.agent.reject(areasOf(review)[0]);

    expect(review.agent.store.state).toEqual({ status: "idle" });
    expect(review.editor.document).toEqual(origin);
  });

  it("accepts each area, the new place first: the document is the proposal document", async ({
    setupEditor,
  }) => {
    const review = await reviewer(setupEditor);
    const proposal = createProposalEditor(
      review.editor.schema,
      review.kept()?.proposal ?? fail(),
    ).document;

    review.agent.accept(areasOf(review)[1]);
    review.agent.accept(areasOf(review)[0]);

    expect(review.agent.store.state).toEqual({ status: "idle" });
    expect(textsOf(review.editor.document)).toEqual(textsOf(proposal));
  });
});

describe("a list item that the agent moves into an item without child blocks", () => {
  // The agent moves a list item into a different item
  // that had no child blocks. The new place is the first child block of that
  // item: the display marks the new group of child blocks as inserted, not
  // the moved item itself.

  const list: PartialBlock[] = [
    { id: "first", type: "bulletListItem", content: "First item" },
    { id: "second", type: "bulletListItem", content: "Second item" },
    { id: "p1", type: "paragraph", content: "Text one here." },
    { id: "p2", type: "paragraph", content: "Text two here." },
  ];

  /** "First item" becomes the child block of "Second item". */
  function moveInto() {
    return toolCallsAnswer({
      toolName: "writeDocument",
      input: {
        markdown:
          "* Second item\n  * First item\n\nText one here.\n\nText two here.\n",
        reason: "First under second.",
      },
    });
  }

  async function reviewer(setupEditor: SetupEditor) {
    const store = appStore();
    const { editor } = await setupEditor({
      mountType: "dom",
      initialContent: list,
      trailingBlock: false,
      extensions: [DocumentAgentExtension(store.options)],
    });
    const review = reviewerOf(editor, [moveInto(), textAnswer("Done.")]);
    await review.agent.send(review.chat, { text: "Move the item." });
    return { ...review, kept: store.kept };
  }

  it("shows the old place and the new place as two areas", async ({
    setupEditor,
  }) => {
    const review = await reviewer(setupEditor);

    expect(areasOf(review)).toHaveLength(2);
    expect(suggestionsOf(review.editor.prosemirrorState.doc)).toEqual([
      "block deletion 1: First item",
      "block insertion 2: First item",
      "insertion 2: First item",
    ]);
  });

  it("accepts the new place: no error, and the old place stays open as a copy", async ({
    setupEditor,
  }) => {
    const review = await reviewer(setupEditor);

    expect(() => review.agent.accept(areasOf(review)[1])).not.toThrow();

    expect(areasOf(review)).toHaveLength(1);
  });

  it("rejects the old place: no error, and the document does not change", async ({
    setupEditor,
  }) => {
    const review = await reviewer(setupEditor);
    const origin = review.agent.mainDocument();

    expect(() => review.agent.reject(areasOf(review)[0])).not.toThrow();

    expect(review.agent.mainDocument()).toEqual(origin);
  });

  it("accepts each area, the new place first: the document is the proposal document", async ({
    setupEditor,
  }) => {
    const review = await reviewer(setupEditor);
    const proposal = createProposalEditor(
      review.editor.schema,
      review.kept()?.proposal ?? fail(),
    ).document;

    review.agent.accept(areasOf(review)[1]);
    review.agent.accept(areasOf(review)[0]);

    expect(review.agent.store.state).toEqual({ status: "idle" });
    expect(review.editor.document).toEqual(proposal);
  });
});

describe("the reasons of a swap of two blocks", () => {
  // The reasons of the two places of a block that a tool call moved,
  // after a later entry that does not touch these blocks. The display of a
  // swap of two blocks can show either block as the moved block, and the
  // choice can change with a change at a different place of the document.

  const paragraphs: PartialBlock[] = [
    { id: "a", type: "paragraph", content: "Alpha text." },
    { id: "b", type: "paragraph", content: "Beta text." },
    { id: "c", type: "paragraph", content: "Gamma text." },
    { id: "d", type: "paragraph", content: "Delta text." },
  ];

  function write(markdown: string, reason: string) {
    return toolCallsAnswer({
      toolName: "writeDocument",
      input: { markdown, reason },
    });
  }

  /** The first tool call: Gamma and Delta change places. */
  function swap() {
    return write(
      "Alpha text.\n\nBeta text.\n\nDelta text.\n\nGamma text.\n",
      "A better order.",
    );
  }

  async function reviewer(
    setupEditor: SetupEditor,
    answers: ReturnType<typeof textAnswer>[],
  ) {
    const { editor } = await setupEditor({
      mountType: "dom",
      initialContent: paragraphs,
      trailingBlock: false,
      extensions: [
        DocumentAgentExtension({ toolkit: markdownToolkitImplementation }),
      ],
    });
    return reviewerOf(editor, answers);
  }

  /** The reasons of the areas that have a suggestion on a block with this text. */
  function reasonsAt(
    review: Awaited<ReturnType<typeof reviewer>>,
    text: string,
  ): string[][] {
    const areas = new Set(
      suggestionsOf(review.editor.prosemirrorState.doc)
        .filter((suggestion) => suggestion.endsWith(`: ${text}`))
        .map((suggestion) => Number(/ (\d+):/.exec(suggestion)?.[1])),
    );
    return areasOf(review)
      .filter((area) => areas.has(area.id))
      .map((area) => area.reasons);
  }

  it("keeps the reason of the swap after a later tool call adds a paragraph at the end", async ({
    setupEditor,
  }) => {
    const review = await reviewer(setupEditor, [
      swap(),
      write(
        "Alpha text.\n\nBeta text.\n\nDelta text.\n\nGamma text.\n\nNew text.\n",
        "A new end.",
      ),
      textAnswer("Done."),
    ]);

    await review.agent.send(review.chat, { text: "Improve the text." });

    // Each area that shows a place of the moved block has the reason of the move.
    const moved = [
      ...reasonsAt(review, "Gamma text."),
      ...reasonsAt(review, "Delta text."),
    ];
    expect(moved.length).toBeGreaterThan(0);
    for (const reasons of moved) {
      expect(reasons).toContain("A better order.");
    }
  });

  it("keeps the reason of the swap after a later tool call adds a paragraph at the start", async ({
    setupEditor,
  }) => {
    const review = await reviewer(setupEditor, [
      swap(),
      write(
        "New text.\n\nAlpha text.\n\nBeta text.\n\nDelta text.\n\nGamma text.\n",
        "A new start.",
      ),
      textAnswer("Done."),
    ]);

    await review.agent.send(review.chat, { text: "Improve the text." });

    expect(areaReasons(review)).toEqual([
      { id: 1, reasons: ["A new start."] },
      { id: 2, reasons: ["A better order."] },
      { id: 3, reasons: ["A better order."] },
    ]);
  });

  it("gives each area a reason after a reject of the new paragraph of the later tool call", async ({
    setupEditor,
  }) => {
    const review = await reviewer(setupEditor, [
      swap(),
      write(
        "New text.\n\nAlpha text.\n\nBeta text.\n\nDelta text.\n\nGamma text.\n",
        "A new start.",
      ),
      textAnswer("Done."),
    ]);
    await review.agent.send(review.chat, { text: "Improve the text." });

    review.agent.reject(areasOf(review)[0]);

    expect(areaReasons(review)).toEqual([
      { id: 1, reasons: ["A better order."] },
      { id: 2, reasons: ["A better order."] },
    ]);
  });
});

describe("the reasons of a text change in a block that the display shows as moved", () => {
  // The reasons of a text change in a block, when the display changes which
  // block it shows as moved (found by a random probe of the test cycles). The
  // tool call "Word in P0." writes the word "new0" in P0. Each area that
  // shows "new0" must have its reason: the changes of a block go with the
  // block when the display shows it at a different place.

  const texts = [
    "P0 stone paper green paper north field.",
    "P1 green paper green stone stone north.",
    "P2 green green wind cloud light paper.",
    "P3 wind river light stone light cloud.",
    "P4 north field green glass north paper.",
    "P5 north north glass stone north stone.",
  ];

  const P0 = "P0 stone paper green paper north new0.";

  const P3 = "P3 wind river new3 stone light cloud.";

  function write(paragraphs: string[], reason: string) {
    return toolCallsAnswer({
      toolName: "writeDocument",
      input: { markdown: `${paragraphs.join("\n\n")}\n`, reason },
    });
  }

  async function reviewer(setupEditor: SetupEditor) {
    const { editor } = await setupEditor({
      mountType: "dom",
      initialContent: texts.map((text, index): PartialBlock => ({
        id: `p${index}`,
        type: "paragraph",
        content: text,
      })),
      trailingBlock: false,
      extensions: [
        DocumentAgentExtension({ toolkit: markdownToolkitImplementation }),
      ],
    });
    const [t0, t1, t2, t3, t4, t5] = texts;
    const review = reviewerOf(editor, [
      write([P0, t1, t2, t3, t4, t5], "Word in P0."),
      write([t2, P0, t1, t3, t4, t5], "P2 first."),
      textAnswer("Done."),
      write([t2, P0, t3, t1, t4, t5], "P1 after P3."),
      write([t2, P0, P3, t1, t4, t5], "Word in P3."),
      textAnswer("Done."),
    ]);
    expect(t0).not.toBe(P0);
    await review.agent.send(review.chat, { text: "First." });
    await review.agent.send(review.chat, { text: "Second." });
    return review;
  }

  /** The reasons of each area whose inserted text has the word. */
  function reasonsWithWord(
    review: Awaited<ReturnType<typeof reviewer>>,
    word: string,
  ): string[][] {
    const ids = new Set(
      suggestionsOf(review.editor.prosemirrorState.doc)
        .filter(
          (suggestion) =>
            suggestion.startsWith("insertion") && suggestion.includes(word),
        )
        .map((suggestion) => Number(/ (\d+):/.exec(suggestion)?.[1])),
    );
    return areasOf(review)
      .filter((area) => ids.has(area.id))
      .map((area) => area.reasons);
  }

  it("gives each area that shows the new word of P0 the reason of the tool call that wrote it, after the second request", async ({
    setupEditor,
  }) => {
    const review = await reviewer(setupEditor);

    const areas = reasonsWithWord(review, "new0");
    expect(areas.length).toBeGreaterThan(0);
    for (const reasons of areas) {
      expect(reasons).toContain("Word in P0.");
    }
  });

  it("gives the text change of P0 the reason of the tool call that wrote it, after an accept of a different area", async ({
    setupEditor,
  }) => {
    const review = await reviewer(setupEditor);
    // The new place of P1.
    const area = areasOf(review).at(-1);
    if (area === undefined) {
      throw new Error("No area");
    }
    expect(area.reasons).toEqual(["P1 after P3."]);

    review.agent.accept(area);

    expect(suggestionsOf(review.editor.prosemirrorState.doc)).toContain(
      "insertion 2: new0",
    );
    // A limit: the area can also have the reason of a move next to it
    // ("P2 first."), from the time when the display showed P0 as moved.
    const [reasons] = reasonsWithWord(review, "new0");
    expect(reasons).toContain("Word in P0.");
  });
});

/**
 * A schema with the block type `note`. With `tone`, the block has the prop
 * `tone` with a default: a later version of the schema.
 */
function noteSchema(tone: boolean) {
  const render = () => {
    const dom = document.createElement("div");
    return { dom, contentDOM: dom };
  };
  const note = tone
    ? createBlockSpec(
        {
          type: "note" as const,
          propSchema: { tone: { default: "info" } },
          content: "inline",
        },
        { render },
      )()
    : createBlockSpec(
        { type: "note" as const, propSchema: {}, content: "inline" },
        { render },
      )();
  return BlockNoteSchema.create().extend({
    blockSpecs: { ...defaultBlockSpecs, note },
  });
}

/** The document hash of each tool call in the messages of a chat that has one. */
function documentHashes(messages: readonly UIMessage[]): string[] {
  return messages.flatMap(({ parts }) =>
    parts.flatMap((part) =>
      isToolUIPart(part) &&
      part.state === "output-available" &&
      typeof part.output === "object" &&
      part.output !== null &&
      "documentHash" in part.output &&
      typeof part.output.documentHash === "string"
        ? [part.output.documentHash]
        : [],
    ),
  );
}

describe("DocumentAgentExtension with acceptAtOnce", () => {
  /** A mounted editor whose agent puts each change into the document at once, with the store of the app. */
  async function directReviewer(
    setupEditor: SetupEditor,
    answers: ReturnType<typeof textAnswer>[],
  ) {
    const store = appStore();
    const { editor } = await setupEditor({
      mountType: "dom",
      initialContent: testDocument,
      trailingBlock: false,
      extensions: [
        DocumentAgentExtension({ ...store.options, acceptAtOnce: true }),
      ],
    });
    return { ...reviewerOf(editor, answers), kept: store.kept };
  }

  it("puts each change into the document at once, with no suggestion, and the log has each tool call with its accept", async ({
    setupEditor,
  }) => {
    const { editor, agent, chat, kept } = await directReviewer(setupEditor, [
      edit("Title", "New title", "A clearer title."),
      textAnswer("Done."),
    ]);

    await agent.send(chat, { text: "Change the title." });

    expect(textsOf(editor.document)[0]).toBe("New title");
    expect(suggestionsOf(editor.prosemirrorState.doc)).toEqual([]);
    expect(agent.store.state).toEqual({ status: "idle" });
    expect(editor.isEditable).toBe(true);
    expect(typesOf(kept())).toEqual(["tool-call", "accept", "review-end"]);
  });

  it("reverts one tool call with one undo", async ({ setupEditor }) => {
    const { editor, agent, chat } = await directReviewer(setupEditor, [
      edit("Title", "New title", "A clearer title."),
      edit("First paragraph.", "One.", "A shorter text."),
      textAnswer("Done."),
    ]);
    await agent.send(chat, { text: "Improve the text." });
    expect(textsOf(editor.document)).toEqual([
      "New title",
      "One.",
      "Second paragraph.",
    ]);

    editor.undo();

    expect(textsOf(editor.document)).toEqual([
      "New title",
      "First paragraph.",
      "Second paragraph.",
    ]);
  });

  it("tells the agent the selection of the user", async ({ setupEditor }) => {
    const { editor, agent, chat, model } = await directReviewer(setupEditor, [
      textAnswer("Done."),
    ]);
    selectText(editor, "Title");

    await agent.send(chat, { text: "Translate this.", useSelection: true });

    expect(lastRequestTexts(model)[0].split("\n").slice(1)).toEqual([
      'The selected text: "Title"',
      'The markdown of its blocks: "# Title"',
    ]);
  });
});

describe("a custom block whose render needs a React context", () => {
  // The document of the proposal is an editor without a view (see
  // `createProposalEditor`). There, the render of the block throws, and the
  // block exports as nothing.

  /** A mounted React editor with a paragraph, the alert and a paragraph. */
  async function contextReviewer(
    setupEditor: SetupEditor,
    answers: ReturnType<typeof textAnswer>[],
  ) {
    const { editor } = await setupEditor({
      schema: contextAlertSchema,
      initialContent: alertDocument,
      trailingBlock: false,
      extensions: [
        DocumentAgentExtension({ toolkit: markdownToolkitImplementation }),
      ],
    });
    return reviewerOf(editor, answers);
  }

  it("runs two tool calls of one run: the changes go into the document, and the block stays", async ({
    setupEditor,
    onTestFinished,
  }) => {
    ignoreMissingContext(onTestFinished);
    const { editor, agent, chat } = await contextReviewer(setupEditor, [
      edit("First paragraph.", "First paragraph, changed.", ""),
      edit("Second paragraph.", "Second paragraph, changed.", ""),
      textAnswer("Done."),
    ]);
    const alert = editor.getBlock("alert");

    await agent.send(chat, { text: "Change the two paragraphs." });
    agent.acceptAll();

    expect(textsOf(editor.document)).toEqual([
      "First paragraph, changed.",
      "Alert text.",
      "Second paragraph, changed.",
    ]);
    expect(editor.getBlock("alert")).toEqual(alert);
  });

  // A known fault: the document of the proposal has no view, thus no context.
  it.fails("shows the block to the agent in a read after a change", async ({
    setupEditor,
    onTestFinished,
  }) => {
    ignoreMissingContext(onTestFinished);
    const { agent, chat, model } = await contextReviewer(setupEditor, [
      edit("First paragraph.", "First paragraph, changed.", ""),
      toolCallsAnswer({ toolName: "readDocument", input: {} }),
      textAnswer("Done."),
    ]);

    await agent.send(chat, { text: "Change the first paragraph." });

    expect(toolResultTexts(model.doStreamCalls[2]).at(-1)).toBe(
      "First paragraph, changed.\n\nAlert text.\n\nSecond paragraph.\n",
    );
  });
});

/**
 * Stops the report of the throw of the alert of `contextAlertSchema` in an
 * editor without a view, until the end of the test. Each other error stays
 * an error of the test.
 */
function ignoreMissingContext(onTestFinished: TestContext["onTestFinished"]) {
  function onError(event: ErrorEvent) {
    if (
      event.error instanceof Error &&
      event.error.message.startsWith("useBlockNoteEditor was called outside")
    ) {
      event.preventDefault();
    }
  }
  window.addEventListener("error", onError);
  onTestFinished(() => {
    window.removeEventListener("error", onError);
  });
}
