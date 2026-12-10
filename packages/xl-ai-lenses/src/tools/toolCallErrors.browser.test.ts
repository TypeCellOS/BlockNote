import { MockLanguageModelV4 } from "ai/test";
import { describe, expect } from "vite-plus/test";

import { markdownToolImplementations } from "../markdown/index.js";
import { testDocument, textsOf } from "../testUtil.js";
import {
  markdownAgentChat,
  appChat,
  textAnswer,
  titleEdit,
  toolCallsAnswer,
  toolErrorTexts,
  transportOf,
} from "../testUtilChat.js";
import type { ToolTarget } from "./tool.js";

// A tool call can go wrong in four layers. Each layer has its own handler,
// and only the first three give the model a result that it can correct:
//
// 1. The tool gives an expected failure (`not-found`, `document-changed`,
//    and so on): a typed output, and the text of the tool for the model.
//    See the test "gives a refused tool call to the model as an error" in
//    `runChatToolCall.browser.test.ts`.
// 2. The input of the call does not fit the schema of the tool: the AI SDK
//    refuses the call before the tool runs.
// 3. The model calls a tool that the agent does not have: the AI SDK
//    refuses the call.
// 4. The tool throws. This is a defect of our code: the request ends with
//    the error. The tool call gets an error output with a fixed text, so
//    that the chat stays valid: each later request works, and the model
//    reads the text there.
//
// The tests of the layers 2 and 3 are tests of the AI SDK, on purpose. The
// toolkit relies on this behavior, and an upgrade of the AI SDK must not
// change it without a test that fails.
//
// Browser tests: the markdown conversions of BlockNote need a DOM.

/** The text that the model gets for a tool call whose tool threw. */
const TOOL_FAULT =
  "This tool call failed: a fault in the app. Check the document to see if its change applied.";

describe("a tool call that goes wrong", () => {
  it("an input that does not fit the schema: the model gets the error of the AI SDK, and corrects its call", async ({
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
        // `old` must be a text.
        toolCallsAnswer({
          toolName: "editText",
          input: { old: 5, new: "A new title", reason: "" },
        }),
        titleEdit("Title", "A new title"),
        textAnswer("Done."),
      ],
    });
    const chat = markdownAgentChat(editor, model);

    await chat.sendMessage({ text: "Give the document a new title." });

    // The chat sent the next request itself, with the error as the result
    // of the call.
    expect(model.doStreamCalls[2].prompt.at(-1)).toMatchObject({
      role: "tool",
      content: [
        {
          type: "tool-result",
          toolName: "editText",
          output: {
            type: "error-text",
            value: expect.stringContaining("Invalid input for tool editText"),
          },
        },
      ],
    });
    expect(chat.status).toBe("ready");
    expect(textsOf(editor.document)[0]).toBe("A new title");
  });

  it("a tool that the agent does not have: the model gets the names of its tools", async ({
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
        toolCallsAnswer({ toolName: "moveBlock", input: {} }),
        textAnswer("I cannot move a block."),
      ],
    });
    const chat = markdownAgentChat(editor, model);

    await chat.sendMessage({ text: "Move the title to the end." });

    expect(model.doStreamCalls[1].prompt.at(-1)).toMatchObject({
      role: "tool",
      content: [
        {
          type: "tool-result",
          toolName: "moveBlock",
          output: {
            type: "error-text",
            value: expect.stringContaining(
              "unavailable tool 'moveBlock'. Available tools: readDocument, writeDocument, editText, replaceRange.",
            ),
          },
        },
      ],
    });
    expect(chat.status).toBe("ready");
    expect(editor.document).toEqual(before);
  });

  it("a tool that throws: the request ends with the error, and the tool call gets an error output with a fixed text", async () => {
    const defect = new Error("A defect in the tool.");
    const target: ToolTarget = {
      async step() {
        throw defect;
      },
    };
    const model = new MockLanguageModelV4({
      doStream: [titleEdit("Title", "A new title"), textAnswer("Done.")],
    });
    const chat = appChat(target, transportOf(model), {
      tools: markdownToolImplementations,
    });

    await chat.sendMessage({ text: "Give the document a new title." });

    expect(chat.status).toBe("error");
    expect(chat.error).toBe(defect);
    // The tool call has an end, but the chat sends no next request itself:
    // the run ended with the error. This relies on the sequence of the AI
    // SDK (the output arrives before the chat has its error).
    expect(chat.messages.at(-1)?.parts.at(-1)).toMatchObject({
      type: "tool-editText",
      state: "output-error",
      errorText: TOOL_FAULT,
    });
    expect(model.doStreamCalls).toHaveLength(1);

    // Each later request works, also one that the app sends itself. The
    // model gets the fixed text, not the message of the defect.
    await chat.sendMessage({ text: "Continue." });

    expect(chat.status).toBe("ready");
    expect(toolErrorTexts(model.doStreamCalls[1])).toEqual([TOOL_FAULT]);
  });
});
