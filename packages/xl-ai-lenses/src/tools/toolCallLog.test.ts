import type { UIMessage } from "ai";
import { describe, expect } from "vite-plus/test";

import { markdownToolDefinitions } from "../definitions/index.js";
import { toolCallLog } from "./toolCallLog.js";

describe("toolCallLog", () => {
  it("gives the tool calls with an output, in the sequence of the messages", () => {
    const messages: UIMessage[] = [
      { id: "m1", role: "user", parts: [{ type: "text", text: "A request." }] },
      {
        id: "m2",
        role: "assistant",
        parts: [
          {
            type: "tool-readDocument",
            toolCallId: "call-1",
            state: "output-available",
            input: {},
            output: { markdown: "# Title\n" },
          },
          { type: "text", text: "A text of the agent." },
        ],
      },
      { id: "m3", role: "user", parts: [{ type: "text", text: "More." }] },
      {
        id: "m4",
        role: "assistant",
        parts: [
          {
            type: "tool-editText",
            toolCallId: "call-2",
            state: "output-available",
            input: { old: "Title", new: "A title", reason: "" },
            output: { changed: true, notes: [], seen: "abc" },
          },
        ],
      },
    ];

    expect(
      toolCallLog<typeof markdownToolDefinitions>(
        messages,
        markdownToolDefinitions,
      ),
    ).toEqual([
      {
        toolName: "readDocument",
        input: {},
        output: { markdown: "# Title\n" },
      },
      {
        toolName: "editText",
        input: { old: "Title", new: "A title", reason: "" },
        output: { changed: true, notes: [], seen: "abc" },
      },
    ]);
  });

  it("leaves out a tool call that has no output", () => {
    const messages: UIMessage[] = [
      {
        id: "m1",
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
            input: { markdown: "# Title\n", reason: "" },
            errorText: "The call failed.",
          },
        ],
      },
    ];

    expect(
      toolCallLog<typeof markdownToolDefinitions>(
        messages,
        markdownToolDefinitions,
      ),
    ).toEqual([]);
  });

  it("leaves out a tool call of a tool that is not in the definitions", () => {
    const messages: UIMessage[] = [
      {
        id: "m1",
        role: "assistant",
        parts: [
          {
            type: "tool-searchWeb",
            toolCallId: "call-1",
            state: "output-available",
            input: { query: "BlockNote" },
            output: { results: [] },
          },
        ],
      },
    ];

    expect(
      toolCallLog<typeof markdownToolDefinitions>(
        messages,
        markdownToolDefinitions,
      ),
    ).toEqual([]);
  });
});
