import type { UseChatHelpers } from "@ai-sdk/react";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect } from "vite-plus/test";

import { markdownToolImplementations } from "../markdown/index.js";
import { createBaseTarget, testDocument, textsOf } from "../testUtil.js";
import {
  markdownAgentChat,
  type AgentMessage,
  modelWithTwoEditsInOneAnswer,
  resultsOf,
  textAnswer,
  toolCallsAnswer,
  toolResultTexts,
} from "../testUtilChat.js";
import { runChatToolCall } from "./runChatToolCall.js";

// A run of the agent in an editor, with the parts of an app (see
// `testUtilChat.ts`). The package has no chat of its own: the app makes a
// `Chat` object, and gives each tool call of that chat to
// `runChatToolCall`.
//
// Browser tests: the markdown conversions of BlockNote need a DOM.

describe("runChatToolCall", () => {
  it("runs the tool calls of the model on the document, and ends with the answer of the model", async ({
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
        toolCallsAnswer({
          toolName: "editText",
          input: { old: "Title", new: "A new title", reason: "A new title." },
        }),
        textAnswer("I changed the title."),
      ],
    });
    const chat = markdownAgentChat(editor, model);

    await chat.sendMessage({ text: "Give the document a new title." });

    expect(chat.status).toBe("ready");
    expect(textsOf(editor.document)).toEqual([
      "A new title",
      "First paragraph.",
      "Second paragraph.",
    ]);
    // One message of the agent has the two tool calls and the answer.
    expect(chat.messages.map((message) => message.role)).toEqual([
      "user",
      "assistant",
    ]);
    expect(chat.messages[1].parts.at(-1)).toMatchObject({
      type: "text",
      text: "I changed the title.",
    });
    // Each model call got the text of each earlier tool call.
    expect(model.doStreamCalls).toHaveLength(3);
    expect(toolResultTexts(model.doStreamCalls[2])).toEqual([
      "# Title\n\nFirst paragraph.\n\nSecond paragraph.\n",
      "OK.",
    ]);
  });

  it("runs two tool calls of one answer in sequence: the second has the output of the first in its log", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: false,
      initialContent: testDocument,
      trailingBlock: false,
    });
    const chat = markdownAgentChat(editor, modelWithTwoEditsInOneAnswer());

    await chat.sendMessage({ text: "Change the first paragraph." });

    expect(textsOf(editor.document)).toEqual([
      "Title",
      "Uno.",
      "Second paragraph.",
    ]);
  });

  it("gives a refused tool call to the model as an error, and the model corrects its call", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: false,
      initialContent: testDocument,
      trailingBlock: false,
    });
    const edit = {
      toolName: "editText",
      input: { old: "Title", new: "A new title", reason: "" },
    };
    const model = new MockLanguageModelV4({
      doStream: [
        // An edit without a read: the agent does not have the document.
        toolCallsAnswer(edit),
        // The refusal showed the document: the same call applies now.
        toolCallsAnswer(edit),
        textAnswer("Done."),
      ],
    });
    const chat = markdownAgentChat(editor, model);

    await chat.sendMessage({ text: "Give the document a new title." });

    expect(textsOf(editor.document)[0]).toBe("A new title");
    expect(model.doStreamCalls[1].prompt.at(-1)).toMatchObject({
      role: "tool",
      content: [
        {
          type: "tool-result",
          output: {
            type: "error-text",
            value: expect.stringContaining("<document>\n# Title"),
          },
        },
      ],
    });
  });

  it("continues a run after a reload: a new chat with the saved messages, and a new runner", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: false,
      initialContent: testDocument,
      trailingBlock: false,
    });
    const before = markdownAgentChat(
      editor,
      new MockLanguageModelV4({
        doStream: [
          toolCallsAnswer({ toolName: "readDocument", input: {} }),
          textAnswer("I read the document."),
        ],
      }),
    );
    await before.sendMessage({ text: "Read the document." });
    // The reload: the app saved the messages, and gives them to a new chat.
    const saved = JSON.parse(JSON.stringify(before.messages)) as AgentMessage[];
    const model = new MockLanguageModelV4({
      doStream: [
        toolCallsAnswer({
          toolName: "editText",
          input: { old: "Title", new: "A new title", reason: "" },
        }),
        textAnswer("Done."),
      ],
    });
    const after = markdownAgentChat(editor, model, saved);

    await after.sendMessage({ text: "Give the document a new title." });

    // The agent has the document from the read before the reload: the edit
    // applies at once.
    expect(resultsOf(after.messages)).toEqual([true, true]);
    expect(textsOf(editor.document)[0]).toBe("A new title");
  });

  it("follows the messages after the app removed an answer: the agent does not have the text of the removed tool calls", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: false,
      initialContent: testDocument,
      trailingBlock: false,
    });
    const edit = {
      toolName: "editText",
      input: { old: "A new title", new: "A different title", reason: "" },
    };
    const model = new MockLanguageModelV4({
      doStream: [
        toolCallsAnswer({ toolName: "readDocument", input: {} }),
        toolCallsAnswer({
          toolName: "editText",
          input: { old: "Title", new: "A new title", reason: "" },
        }),
        textAnswer("Done."),
        // The answers after `regenerate`. The model does not have the read
        // and the edit of the removed answer.
        toolCallsAnswer(edit),
        toolCallsAnswer(edit),
        textAnswer("Done again."),
      ],
    });
    const chat = markdownAgentChat(editor, model);
    await chat.sendMessage({ text: "Give the document a new title." });

    // The app makes the answer again: the chat removes the answer, with
    // its tool calls. The change of the removed edit stays in the document.
    await chat.regenerate();

    // The first edit is refused, and its output shows the document. Then
    // the same edit applies.
    expect(resultsOf(chat.messages)).toEqual([false, true]);
    expect(textsOf(editor.document)[0]).toBe("A different title");
  });

  it("returns false, and runs nothing, for a tool call that is not a call of a tool of the set", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: false,
      initialContent: testDocument,
      trailingBlock: false,
    });
    const before = editor.document;
    const chat = markdownAgentChat(editor, new MockLanguageModelV4());
    const options = {
      tools: markdownToolImplementations,
      target: createBaseTarget(editor),
    };

    // A different tool of the app.
    expect(
      await runChatToolCall(
        chat,
        { toolName: "searchWeb", input: {}, toolCallId: "call-a" },
        options,
      ),
    ).toBe(false);
    // A tool that the chat does not know at development time.
    expect(
      await runChatToolCall(
        chat,
        {
          toolName: "readDocument",
          input: {},
          toolCallId: "call-b",
          dynamic: true,
        },
        options,
      ),
    ).toBe(false);
    expect(editor.document).toEqual(before);
    expect(chat.messages).toEqual([]);
  });

  it("does not accept the value of the hook `useChat`: the compiler refuses it", () => {
    // The value of the hook has the messages of the last render. A second
    // tool call of one answer can run before the next render, and its log
    // is then without the output of the first call.
    function withTheValueOfTheHook(
      chat: UseChatHelpers<AgentMessage>,
      target: ReturnType<typeof createBaseTarget>,
    ) {
      return runChatToolCall(
        // @ts-expect-error The value of the hook is not a `Chat` object.
        chat,
        { toolName: "readDocument", input: {}, toolCallId: "call-1" },
        { tools: markdownToolImplementations, target },
      );
    }

    expect(withTheValueOfTheHook).toBeTypeOf("function");
  });
});
