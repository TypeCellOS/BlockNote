import {
  getStaticToolName,
  isStaticToolUIPart,
  tool,
  type UIMessage,
} from "ai";
import { describe, expect } from "vite-plus/test";
import * as z from "zod/mini";

import { createBaseTarget } from "./baseTarget.js";
import { runToolCall } from "./runToolCall.js";
import type { ToolImplementations, ToolTarget } from "./tool.js";

// A small tool set that is not the markdown tools: the function knows no
// tool.
const definitions = {
  countBlocks: tool({
    description: "Counts the blocks of the document.",
    inputSchema: z.object({}),
    outputSchema: z.object({ count: z.number() }),
  }),
  countCalls: tool({
    description: "Counts the earlier tool calls with a label.",
    inputSchema: z.object({ label: z.string() }),
    outputSchema: z.object({ label: z.string(), calls: z.number() }),
  }),
};

const implementations: ToolImplementations<typeof definitions> = {
  countBlocks: (editor) => ({ output: { count: editor.document.length } }),
  countCalls: (_editor, { label }, messages) => ({
    output: {
      label,
      calls: messages
        .flatMap((message) => message.parts)
        .filter(
          (part) =>
            isStaticToolUIPart(part) &&
            part.state === "output-available" &&
            getStaticToolName(part) === "countCalls",
        ).length,
    },
  }),
};

describe("runToolCall", () => {
  it("runs the implementation with the name of the call on the document of the target", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      initialContent: [
        { type: "paragraph", content: "One." },
        { type: "paragraph", content: "Two." },
      ],
      trailingBlock: false,
    });

    const output = await runToolCall(
      implementations,
      createBaseTarget(editor),
      { toolName: "countBlocks", input: {}, toolCallId: "call-1" },
      [],
    );

    expect(output).toEqual({ count: 2 });
  });

  it("gives the implementation the input of the call and the messages of the run", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor();
    const messages: UIMessage[] = [
      {
        id: "agent",
        role: "assistant",
        parts: [
          {
            type: "tool-countBlocks",
            toolCallId: "a",
            state: "output-available",
            input: {},
            output: { count: 1 },
          },
          {
            type: "tool-countCalls",
            toolCallId: "b",
            state: "output-available",
            input: { label: "first" },
            output: { label: "first", calls: 0 },
          },
        ],
      },
    ];

    const output = await runToolCall(
      implementations,
      createBaseTarget(editor),
      { toolName: "countCalls", input: { label: "second" }, toolCallId: "c" },
      messages,
    );

    expect(output).toEqual({ label: "second", calls: 1 });
  });

  it("runs the tool call as one step of the target, with the ID of the call", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor();
    const steps: string[] = [];
    // A target that records its steps.
    const base = createBaseTarget(editor);
    const target: ToolTarget = {
      step: (run, toolCallId) => {
        steps.push(toolCallId);
        return base.step(run, toolCallId);
      },
    };

    await runToolCall(
      implementations,
      target,
      { toolName: "countBlocks", input: {}, toolCallId: "call-7" },
      [],
    );

    expect(steps).toEqual(["call-7"]);
  });
});
