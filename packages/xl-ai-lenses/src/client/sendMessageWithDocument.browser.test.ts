import { MockLanguageModelV4 } from "ai/test";
import { describe, expect } from "vite-plus/test";

import { markdownToolkitImplementation } from "../markdown/index.js";
import { createBaseTarget, testDocument, textsOf } from "../testUtil.js";
import {
  markdownAgentChat,
  resultsOf,
  textAnswer,
  titleEdit,
} from "../testUtilChat.js";
import { hashText } from "../tools/index.js";
import { sendMessageWithDocument } from "./sendMessageWithDocument.js";

// The read that the editor makes for the agent when the user sends a
// message, with the parts of an app (see `testUtilChat.ts`): a data part of
// the message of the user.
//
// Browser tests: the markdown conversions of BlockNote need a DOM.

const TEST_MARKDOWN = "# Title\n\nFirst paragraph.\n\nSecond paragraph.\n";

/** The types of the parts of a message, without the starts of the steps. */
function partTypes(message: { parts: { type: string }[] }): string[] {
  return message.parts
    .map((part) => part.type)
    .filter((type) => type !== "step-start");
}

describe("sendMessageWithDocument", () => {
  it("adds the read to the message of the user, and the agent needs no model call for the read", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: false,
      initialContent: testDocument,
      trailingBlock: false,
    });
    // The model makes no read: its first answer is the edit.
    const model = new MockLanguageModelV4({
      doStream: [titleEdit("Title", "A new title"), textAnswer("Done.")],
    });
    const chat = markdownAgentChat(editor, model);

    await sendMessageWithDocument(
      chat,
      { text: "Give the document a new title." },
      {
        toolkit: markdownToolkitImplementation,
        target: createBaseTarget(editor),
      },
    );

    // One message for the request: the read is a data part of it.
    expect(chat.messages.map((message) => message.role)).toEqual([
      "user",
      "assistant",
    ]);
    expect(chat.messages[0].parts).toEqual([
      { type: "text", text: "Give the document a new title." },
      {
        type: "data-document",
        data: {
          source: TEST_MARKDOWN,
          documentHash: hashText(TEST_MARKDOWN),
        },
      },
    ]);
    expect(partTypes(chat.messages[1])).toEqual(["tool-editText", "text"]);
    // The first model call got the read as a text of the message of the
    // user. The edit applied at once.
    expect(model.doStreamCalls[0].prompt.slice(1)).toEqual([
      {
        role: "user",
        content: [
          { type: "text", text: "Give the document a new title." },
          {
            type: "text",
            text: `Called the readDocument tool with the following input: {}\nResult of calling the readDocument tool:\n${TEST_MARKDOWN}`,
          },
        ],
      },
    ]);
    expect(resultsOf(chat.messages)).toEqual([true]);
    expect(model.doStreamCalls).toHaveLength(2);
    expect(textsOf(editor.document)[0]).toBe("A new title");
  });

  it("adds no read if the agent has the current document", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: false,
      initialContent: testDocument,
      trailingBlock: false,
    });
    const chat = markdownAgentChat(
      editor,
      new MockLanguageModelV4({
        doStream: [
          titleEdit("Title", "A new title"),
          textAnswer("Done."),
          textAnswer("It has three blocks."),
        ],
      }),
    );
    const sending = {
      toolkit: markdownToolkitImplementation,
      target: createBaseTarget(editor),
    };
    await sendMessageWithDocument(
      chat,
      { text: "Give the document a new title." },
      sending,
    );

    // The agent knows its own change: the document is the text that it has.
    await sendMessageWithDocument(
      chat,
      { text: "How many blocks has it?" },
      sending,
    );

    expect(chat.messages.map((message) => message.role)).toEqual([
      "user",
      "assistant",
      "user",
      "assistant",
    ]);
    expect(partTypes(chat.messages[2])).toEqual(["text"]);
  });

  it("adds a new read after a change of a user, and the next change of the agent applies at once", async ({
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
        titleEdit("A new title", "A different title"),
        textAnswer("Done again."),
      ],
    });
    const chat = markdownAgentChat(editor, model);
    const sending = {
      toolkit: markdownToolkitImplementation,
      target: createBaseTarget(editor),
    };
    await sendMessageWithDocument(
      chat,
      { text: "Give the document a new title." },
      sending,
    );
    editor.updateBlock("p2", { content: "A user changed this." });

    await sendMessageWithDocument(
      chat,
      { text: "Change the title again." },
      sending,
    );

    expect(partTypes(chat.messages[2])).toEqual(["text", "data-document"]);
    expect(partTypes(chat.messages[3])).toEqual(["tool-editText", "text"]);
    // Without the new read, the strict check refuses the edit one time.
    expect(resultsOf(chat.messages)).toEqual([true, true]);
    expect(model.doStreamCalls).toHaveLength(4);
    expect(textsOf(editor.document)).toEqual([
      "A different title",
      "First paragraph.",
      "A user changed this.",
    ]);
  });
});
