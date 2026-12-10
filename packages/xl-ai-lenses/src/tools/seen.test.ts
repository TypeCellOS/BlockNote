import type { UIMessage } from "ai";
import { describe, expect } from "vite-plus/test";

import { seenIn } from "./seen.js";

describe("seenIn", () => {
  it("gives the hash of the last part that shows the agent the document: the read of the editor, or a tool call", () => {
    const messages: UIMessage[] = [
      {
        id: "request",
        role: "user",
        parts: [
          { type: "text", text: "Give the document a new title." },
          {
            type: "data-document",
            data: { source: "# Title\n", documentHash: "read" },
          },
        ],
      },
      {
        id: "answer",
        role: "assistant",
        parts: [
          {
            type: "tool-editText",
            toolCallId: "call-1",
            state: "output-available",
            input: { old: "Title", new: "A title", reason: "" },
            output: { changed: true, notes: [], documentHash: "edit" },
          },
          { type: "text", text: "Done." },
        ],
      },
    ];

    expect(seenIn(messages)).toBe("edit");
    expect(seenIn(messages.slice(0, 1))).toBe("read");
  });

  it("leaves out each part that shows nothing of the document", () => {
    const messages: UIMessage[] = [
      {
        id: "request",
        role: "user",
        parts: [
          {
            type: "data-document",
            data: { source: "# Title\n", documentHash: "read" },
          },
        ],
      },
      {
        id: "answer",
        role: "assistant",
        parts: [
          // The editor did not run this call yet.
          {
            type: "tool-readDocument",
            toolCallId: "call-1",
            state: "input-available",
            input: {},
          },
          // This call failed with an exception.
          {
            type: "tool-writeDocument",
            toolCallId: "call-2",
            state: "output-error",
            input: { markdown: "# A title\n", reason: "" },
            errorText: "The call failed.",
          },
          // A failure without the document.
          {
            type: "tool-writeDocument",
            toolCallId: "call-3",
            state: "output-available",
            input: { markdown: "# A title\n", reason: "" },
            output: { error: "invalid-document" },
          },
          // A tool of the app that does not show the document.
          {
            type: "tool-searchWeb",
            toolCallId: "call-4",
            state: "output-available",
            input: { query: "BlockNote" },
            output: { results: [] },
          },
        ],
      },
    ];

    expect(seenIn(messages)).toBe("read");
  });

  it("takes the hash of each tool output that has it, also of a tool of the app", () => {
    const messages: UIMessage[] = [
      {
        id: "answer",
        role: "assistant",
        parts: [
          {
            type: "tool-readDocument",
            toolCallId: "call-1",
            state: "output-available",
            input: {},
            output: { source: "# Title\n", documentHash: "read" },
          },
          {
            type: "tool-appTool",
            toolCallId: "call-2",
            state: "output-available",
            input: {},
            output: { documentHash: "app" },
          },
        ],
      },
    ];

    expect(seenIn(messages)).toBe("app");
  });

  it("gives undefined if the agent did not see the document", () => {
    expect(
      seenIn([
        { id: "request", role: "user", parts: [{ type: "text", text: "Hi." }] },
      ]),
    ).toBeUndefined();
  });
});
