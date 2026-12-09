import {
  asSchema,
  convertToModelMessages,
  type FlexibleSchema,
  type UIMessage,
} from "ai";
import { describe, expect } from "vite-plus/test";

import { markdownToolDefinitions } from "./markdownTools.js";

type ToolName = keyof typeof markdownToolDefinitions;
const names = Object.keys(markdownToolDefinitions) as ToolName[];

/**
 * The result that the model gets for an output of a tool: what the AI SDK
 * makes of a chat message with that output, as in a chat route. The type
 * `error-text` is a failed call for the model.
 */
async function modelResult(
  name: ToolName,
  output: unknown,
): Promise<{ type: "text" | "error-text"; value: string }> {
  const messages: UIMessage[] = [
    { id: "m1", role: "user", parts: [{ type: "text", text: "A request." }] },
    {
      id: "m2",
      role: "assistant",
      parts: [
        {
          type: `tool-${name}`,
          toolCallId: "call-1",
          state: "output-available",
          input: {},
          output,
        },
      ],
    },
  ];
  const modelMessages = await convertToModelMessages(messages, {
    tools: markdownToolDefinitions,
  });
  const results = modelMessages.flatMap((message) =>
    message.role === "tool" ? message.content : [],
  );
  const result = results.at(-1);
  if (
    result?.type !== "tool-result" ||
    (result.output.type !== "text" && result.output.type !== "error-text")
  ) {
    throw new Error("The messages have no tool result with text");
  }
  return { type: result.output.type, value: result.output.value };
}

describe("the definitions of the markdown tools", () => {
  it("give the model a schema that requires each field of an input", async () => {
    for (const name of names) {
      const inputSchema: FlexibleSchema<unknown> =
        markdownToolDefinitions[name].inputSchema;
      const schema = await asSchema(inputSchema).jsonSchema;

      expect(schema.required ?? []).toEqual(
        Object.keys(schema.properties ?? {}),
      );
    }
  });

  it("give the model the description of each field of an input", async () => {
    for (const name of names) {
      const inputSchema: FlexibleSchema<unknown> =
        markdownToolDefinitions[name].inputSchema;
      const schema = await asSchema(inputSchema).jsonSchema;

      for (const property of Object.values(schema.properties ?? {})) {
        expect(property).toMatchObject({
          type: "string",
          description: expect.any(String),
        });
      }
    }
  });

  it("do not accept an input without a field: the AI SDK tells the model", async () => {
    const { inputSchema } = markdownToolDefinitions.writeDocument;

    const checked = await asSchema(inputSchema).validate?.({
      markdown: "# A new title\n",
    });

    expect(checked?.success).toBe(false);
  });
});

describe("the result for the model", () => {
  it("is the markdown of a read, as text", async () => {
    expect(
      await modelResult("readDocument", { markdown: "# Title\n" }),
    ).toEqual({ type: "text", value: "# Title\n" });
  });

  it("is one short line for a change, without the hash of the text", async () => {
    expect(
      await modelResult("writeDocument", {
        changed: true,
        notes: [],
        documentHash: "abc",
      }),
    ).toEqual({ type: "text", value: "OK." });
    expect(
      await modelResult("writeDocument", {
        changed: false,
        notes: [],
        documentHash: "abc",
      }),
    ).toEqual({
      type: "text",
      value: "No change: the document already has this text.",
    });
  });

  it("has one line for each note", async () => {
    expect(
      await modelResult("writeDocument", {
        changed: true,
        notes: [
          { warning: "block-shape-replaced", text: "The report" },
          { warning: "merged-cells-removed" },
        ],
        documentHash: "abc",
      }),
    ).toEqual({
      type: "text",
      value: [
        "OK.",
        'Warning: a block was replaced with a block of a different type, and its old content was lost, at the block "The report".',
        "Warning: a table lost its merged cells, because markdown does not show them.",
      ].join("\n"),
    });
  });

  it("is an error with the current document after a write on a changed document", async () => {
    expect(
      await modelResult("writeDocument", {
        error: "document-changed",
        markdown: "# Title\n",
      }),
    ).toEqual({
      type: "error-text",
      value:
        "Changed: nothing was written. The document does not have the text that you read: another writer changed it, or you did not read it. Make your change again on the current document.\n\nThe current document:\n<document>\n# Title\n\n</document>",
    });
  });

  it("is an error that tells the agent what to do if `old` of an edit is not in the document one time", async () => {
    expect(await modelResult("editText", { error: "not-found" })).toEqual({
      type: "error-text",
      value:
        "Not found: nothing was written. The markdown of the document does not contain `old`. Copy `old` exactly from the markdown of the document, with its markup.",
    });
    expect(
      await modelResult("editText", { error: "not-unique", count: 3 }),
    ).toEqual({
      type: "error-text",
      value:
        "Not unique: nothing was written. The markdown of the document contains `old` 3 times. Add more of the text around it to `old`.",
    });
  });

  it("is the same error for an edit on a changed document as for a write", async () => {
    const output = { error: "document-changed", markdown: "# Title\n" };

    expect(await modelResult("editText", output)).toEqual(
      await modelResult("writeDocument", output),
    );
  });

  it("is an error that names the text of a range that is not in the document one time", async () => {
    expect(
      await modelResult("replaceRange", { error: "not-found", field: "from" }),
    ).toEqual({
      type: "error-text",
      value:
        "Not found: nothing was written. The markdown of the document does not contain `from`. Copy `from` exactly from the markdown of the document, with its markup.",
    });
    expect(
      await modelResult("replaceRange", {
        error: "not-unique",
        field: "to",
        count: 2,
      }),
    ).toEqual({
      type: "error-text",
      value:
        "Not unique: nothing was written. The markdown of the document contains `to` 2 times after `from`. Add more words to `to`.",
    });
  });

  it("is the same text for an edit that applied as for a write", async () => {
    expect(
      await modelResult("editText", {
        changed: true,
        notes: [],
        documentHash: "abc",
      }),
    ).toEqual({ type: "text", value: "OK." });
  });

  it("is an error that tells the agent that an invalid document was not written", async () => {
    expect(
      await modelResult("writeDocument", { error: "invalid-document" }),
    ).toEqual({
      type: "error-text",
      value: expect.stringContaining("nothing was written"),
    });
  });
});
