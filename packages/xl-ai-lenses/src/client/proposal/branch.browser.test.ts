import { createExtension, type PartialBlock } from "@blocknote/core";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect } from "vite-plus/test";

import type { SetupEditor } from "../../../../../tests/src/commands/browser/setupEditor.js";
import { suggestionsOf, testDocument, textsOf } from "../../testUtil.js";
import {
  appChat,
  textAnswer,
  titleEdit,
  toolCallsAnswer,
  transportOf,
} from "../../testUtilChat.js";
import { markdownTools } from "../../tools/index.js";
import { DocumentAgentExtension } from "./branch.js";

// The review of a proposal in a mounted editor: the editor has only the
// extension, which adds the suggestion marks itself.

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
      DocumentAgentExtension(),
      ...(boundToYDoc ? [BoundToYDoc] : []),
    ],
  });
  const agent = editor.getExtension(DocumentAgentExtension);
  if (agent === undefined) {
    throw new Error("The editor has no document agent extension");
  }
  const model = new MockLanguageModelV4({ doStream: answers });
  const chat = appChat(agent.target, transportOf(model), {
    tools: markdownTools,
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

/** An answer of the model with one call of `editText`. */
function edit(old: string, text: string, reason: string) {
  return toolCallsAnswer({
    toolName: "editText",
    input: { old, new: text, reason },
  });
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

    expect(agent.store.state.status).toBe("reviewing");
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

  it("refuses a request in an editor that is bound to a Y.Doc, before the run starts", async ({
    setupEditor,
  }) => {
    const { editor, agent, chat, model } = await setup(
      setupEditor,
      titleChange(),
      { boundToYDoc: true },
    );

    await expect(
      agent.send(chat, { text: "Change the title." }),
    ).rejects.toThrow("The editor is bound to a Y.Doc");

    expect(model.doStreamCalls).toHaveLength(0);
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
});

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
