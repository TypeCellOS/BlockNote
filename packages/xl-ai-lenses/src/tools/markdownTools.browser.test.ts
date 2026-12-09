import type { BlockNoteEditor, PartialBlock } from "@blocknote/core";
import type { InferToolInput, InferToolOutput, UIMessage } from "ai";
import { describe, expect } from "vite-plus/test";

import type { SetupEditor } from "../../../../tests/src/commands/browser/setupEditor.js";
import type { markdownToolDefinitions } from "../definitions/index.js";
import { testDocument, textsOf, valid } from "../testUtil.js";
import { createBaseTarget } from "./baseTarget.js";
import { hashText } from "./hash.js";
import { markdownTools, seenIn } from "./markdownTools.js";
import { runToolCall } from "./runToolCall.js";

// Browser tests: the markdown conversions of BlockNote need a DOM.

type Definitions = typeof markdownToolDefinitions;
/** The earlier tool calls of a run with their outputs, as a chat has them. */
type Log = {
  [Name in keyof Definitions]: {
    toolName: Name;
    input: InferToolInput<Definitions[Name]>;
    output: InferToolOutput<Definitions[Name]>;
  };
}[keyof Definitions][];
type Input<Name extends keyof Definitions> = InferToolInput<Definitions[Name]>;

/** The markdown of the test document. */
const TEST_MARKDOWN = "# Title\n\nFirst paragraph.\n\nSecond paragraph.\n";

/**
 * The messages of a chat with the tool calls of a log: one message of the
 * agent, with each call and its output.
 */
function messagesOf(log: Log): UIMessage[] {
  return [
    {
      id: "agent",
      role: "assistant",
      parts: log.map(({ toolName, input, output }, index) => ({
        type: `tool-${toolName}`,
        toolCallId: `call-${index + 1}`,
        state: "output-available",
        input,
        output,
      })),
    },
  ];
}

/**
 * One run of an agent on the base of an editor: the tools, and the log of
 * the run. A change of a tool call goes into the document of the editor.
 * `log` can be the log of a run that started in a different place.
 */
function startRun(editor: BlockNoteEditor<any, any, any>, log: Log = []) {
  const target = createBaseTarget(editor);
  /** Runs one tool call, and adds it to the log, as a chat does with its messages. */
  async function call<Name extends keyof Definitions>(
    toolName: Name,
    input: Input<Name>,
  ) {
    const toolCallId = `call-${log.length + 1}`;
    const output = await runToolCall(
      markdownTools,
      target,
      { toolName, input, toolCallId },
      messagesOf(log),
    );
    // TypeScript cannot relate the three fields for a name that is a type
    // parameter.
    log.push({ toolName, input, output } as Log[number]);
    return output;
  }
  return {
    log,
    read: () => call("readDocument", {}),
    write: (input: Input<"writeDocument">) => call("writeDocument", input),
    edit: (input: Input<"editText">) => call("editText", input),
    replace: (input: Input<"replaceRange">) => call("replaceRange", input),
  };
}

/**
 * An editor with the test document, and one run on it. The editor has no
 * view: the tools need only the document. It has no trailing block: it must
 * not add a block that the document does not have.
 */
async function setup(
  setupEditor: SetupEditor,
  blocks: PartialBlock[] = testDocument,
) {
  const { editor } = await setupEditor({
    mountType: false,
    initialContent: blocks,
    trailingBlock: false,
  });
  return { editor, ...startRun(editor) };
}

/** A document with a table between two paragraphs. */
const tableDocument: PartialBlock[] = [
  { id: "intro", type: "paragraph", content: "The plans:" },
  {
    id: "plans",
    type: "table",
    content: {
      type: "tableContent",
      headerRows: 1,
      rows: [
        { cells: ["Plan", "Price"] },
        { cells: ["Free", "0 euros"] },
        { cells: ["Team", "12 euros"] },
        { cells: ["Business", "40 euros"] },
      ],
    },
  },
  { id: "outro", type: "paragraph", content: "Ask the team for a change." },
];

/** A document with a code block of three lines. */
const codeDocument: PartialBlock[] = [
  {
    id: "code",
    type: "codeBlock",
    props: { language: "typescript" },
    content: "const a = 1;\nconst b = 2;\nconst c = 3;",
  },
];

/** The line of the markdown that has the text, without its line break. */
function lineWith(markdown: string, text: string): string {
  const line = markdown
    .split("\n")
    .find((candidate) => candidate.includes(text));
  if (line === undefined) {
    throw new Error(`The markdown has no line with "${text}".`);
  }
  return line;
}

/** The text of each cell of the table, row by row. */
function rowsOf(editor: BlockNoteEditor<any, any, any>): string[][] {
  const [table] = editor.document.filter((block) => block.type === "table");
  if (table === undefined || Array.isArray(table.content)) {
    return [];
  }
  return (table.content as { rows: { cells: unknown[] }[] }).rows.map((row) =>
    row.cells.map((cell) => {
      const content = Array.isArray(cell)
        ? cell
        : (cell as { content: { text?: string }[] }).content;
      return content.map((part: { text?: string }) => part.text ?? "").join("");
    }),
  );
}

describe("readDocument", () => {
  it("gives the markdown of the document", async ({ setupEditor }) => {
    const { read } = await setup(setupEditor);

    expect(await read()).toEqual({
      markdown: "# Title\n\nFirst paragraph.\n\nSecond paragraph.\n",
      documentHash: hashText(
        "# Title\n\nFirst paragraph.\n\nSecond paragraph.\n",
      ),
    });
  });
});

describe("writeDocument", () => {
  it("writes the full document that the agent read", async ({
    setupEditor,
  }) => {
    const { editor, read, write } = await setup(setupEditor);
    await read();
    const markdown =
      "# Title\n\nFirst paragraph, changed.\n\nSecond paragraph.\n";

    const output = await write({
      markdown,
      reason: "Change the first paragraph.",
    });

    expect(output).toEqual({
      changed: true,
      notes: [],
      documentHash: hashText(markdown),
    });
    expect(textsOf(editor.document)).toEqual([
      "Title",
      "First paragraph, changed.",
      "Second paragraph.",
    ]);
  });

  it("applies only the changes: a block keeps its ID and the data that markdown does not show", async ({
    setupEditor,
  }) => {
    const { editor, read, write } = await setup(setupEditor, [
      {
        id: "p1",
        type: "paragraph",
        props: { textColor: "blue" },
        content: "First paragraph.",
      },
    ]);
    await read();

    await write({ markdown: "First paragraph, changed.\n", reason: "" });

    expect(editor.document).toMatchObject([
      { id: "p1", props: { textColor: "blue" } },
    ]);
    expect(textsOf(editor.document)).toEqual(["First paragraph, changed."]);
  });

  it("applies a second write without a new read: the agent knows its own change", async ({
    setupEditor,
  }) => {
    const { editor, read, write } = await setup(setupEditor);
    await read();
    await write({ markdown: "# Title\n\nOne.\n", reason: "" });

    const second = await write({
      markdown: "# Title\n\nOne.\n\nTwo.\n",
      reason: "",
    });

    expect(second).toMatchObject({ changed: true });
    expect(textsOf(editor.document)).toEqual(["Title", "One.", "Two."]);
  });

  it("gives no change for the markdown that the document already has", async ({
    setupEditor,
  }) => {
    const { editor, read, write } = await setup(setupEditor);
    const { markdown } = await read();
    const before = editor.document;

    const output = await write({ markdown, reason: "" });

    expect(output).toEqual({
      changed: false,
      notes: [],
      documentHash: hashText(markdown),
    });
    expect(editor.document).toEqual(before);
  });

  it("gives an error if a user changed the document after the read of the agent", async ({
    setupEditor,
  }) => {
    const { editor, read, write } = await setup(setupEditor);
    await read();
    editor.updateBlock("p2", { content: "A user changed this." });
    const before = editor.document;

    const output = await write({ markdown: "# A new title\n", reason: "" });

    // The output shows the agent the document as it is now.
    expect(output).toEqual({
      error: "document-changed",
      markdown: "# Title\n\nFirst paragraph.\n\nA user changed this.\n",
      documentHash: hashText(
        "# Title\n\nFirst paragraph.\n\nA user changed this.\n",
      ),
    });
    expect(editor.document).toEqual(before);
  });

  it("gives an error if a user changed the document after a write of the agent", async ({
    setupEditor,
  }) => {
    const { editor, read, write } = await setup(setupEditor);
    await read();
    await write({ markdown: "# Title\n\nOne.\n", reason: "" });
    editor.updateBlock("title", { content: "A user changed this." });
    const before = editor.document;

    const output = await write({ markdown: "# Title\n\nTwo.\n", reason: "" });

    expect(output).toMatchObject({ error: "document-changed" });
    expect(editor.document).toEqual(before);
  });

  it("applies after a refused write without a new read: the refusal showed the document", async ({
    setupEditor,
  }) => {
    const { editor, read, write } = await setup(setupEditor);
    await read();
    editor.updateBlock("p2", { content: "A user changed this." });
    const refused = await write({ markdown: "# A new title\n", reason: "" });
    if (!("markdown" in refused)) {
      throw new Error("The write was not refused");
    }

    const output = await write({
      markdown: refused.markdown.replace("# Title", "# A new title"),
      reason: "",
    });

    expect(output).toMatchObject({ changed: true });
    expect(textsOf(editor.document)).toEqual([
      "A new title",
      "First paragraph.",
      "A user changed this.",
    ]);
  });

  it("looks past a write that failed for a different reason: the text that the agent saw before it counts", async ({
    setupEditor,
  }) => {
    const { editor } = await setup(setupEditor);
    // The log of a run: a read, then a write of markdown that the document
    // does not allow.
    const { write } = startRun(editor, [
      {
        toolName: "readDocument",
        input: {},
        output: {
          markdown: "# Title\n\nFirst paragraph.\n\nSecond paragraph.\n",
          documentHash: hashText(
            "# Title\n\nFirst paragraph.\n\nSecond paragraph.\n",
          ),
        },
      },
      {
        toolName: "writeDocument",
        input: { markdown: "", reason: "" },
        output: { error: "invalid-document" },
      },
    ]);

    const output = await write({ markdown: "# Title\n\nOne.\n", reason: "" });

    expect(output).toMatchObject({ changed: true });
    expect(textsOf(editor.document)).toEqual(["Title", "One."]);
  });

  it("gives an error if the agent did not read the document in this run", async ({
    setupEditor,
  }) => {
    const { editor, read } = await setup(setupEditor);
    // A read of an earlier run. Each run has its own log.
    await read();
    const before = editor.document;

    const laterRun = startRun(editor);
    const output = await laterRun.write({
      markdown: "# A new title\n",
      reason: "",
    });

    expect(output).toMatchObject({ error: "document-changed" });
    expect(editor.document).toEqual(before);
  });

  it("writes the document that the editor read for the agent in the message of the user", async ({
    setupEditor,
  }) => {
    const { editor } = await setup(setupEditor);
    // A request with the read of the editor, and no tool call yet.
    const messages: UIMessage[] = [
      {
        id: "request",
        role: "user",
        parts: [
          { type: "text", text: "Give the document a new title." },
          {
            type: "data-document",
            data: {
              markdown: TEST_MARKDOWN,
              documentHash: hashText(TEST_MARKDOWN),
            },
          },
        ],
      },
    ];

    const result = markdownTools.writeDocument(
      editor,
      {
        markdown: "# A new title\n\nFirst paragraph.\n\nSecond paragraph.\n",
        reason: "",
      },
      messages,
    );

    expect(result.change).toMatchObject({
      operations: [{ type: "update", id: "title" }],
    });
  });

  it("gives a note for a warning of the lens, with the text of the block", async ({
    setupEditor,
  }) => {
    const { read, write } = await setup(setupEditor, [
      {
        id: "file",
        type: "file",
        props: { name: "report.pdf", url: "https://example.com/report.pdf" },
      },
    ]);
    const { markdown } = await read();

    // Markdown shows a file block without a caption as a link in a
    // paragraph. A change of the link text makes the block a paragraph.
    const output = valid(
      await write({
        markdown: markdown.replace("report.pdf", "The report"),
        reason: "",
      }),
    );

    expect(output.notes).toEqual([
      { warning: "block-shape-replaced", text: "The report" },
    ]);
  });
});

describe("editText", () => {
  it("replaces one text of the document", async ({ setupEditor }) => {
    const { editor, read, edit } = await setup(setupEditor);
    await read();

    const output = await edit({
      old: "First paragraph.",
      new: "First paragraph, changed.",
      reason: "Change the first paragraph.",
    });

    expect(output).toEqual({
      changed: true,
      notes: [],
      documentHash: hashText(
        "# Title\n\nFirst paragraph, changed.\n\nSecond paragraph.\n",
      ),
    });
    expect(textsOf(editor.document)).toEqual([
      "Title",
      "First paragraph, changed.",
      "Second paragraph.",
    ]);
  });

  it("applies only the change: a block keeps its ID and the data that markdown does not show", async ({
    setupEditor,
  }) => {
    const { editor, read, edit } = await setup(setupEditor, [
      {
        id: "p1",
        type: "paragraph",
        props: { textColor: "blue" },
        content: "First paragraph.",
      },
    ]);
    await read();

    await edit({ old: "First", new: "The first", reason: "" });

    expect(editor.document).toMatchObject([
      { id: "p1", props: { textColor: "blue" } },
    ]);
    expect(textsOf(editor.document)).toEqual(["The first paragraph."]);
  });

  it("reads `new` as markdown, and uses each of its characters as it is", async ({
    setupEditor,
  }) => {
    const { editor, read, edit } = await setup(setupEditor);
    await read();

    // `$&` is a pattern for the replace function of a string.
    await edit({ old: "First", new: "**$&**", reason: "" });

    expect(editor.getBlock("p1")?.content).toEqual([
      { type: "text", text: "$&", styles: { bold: true } },
      { type: "text", text: " paragraph.", styles: {} },
    ]);
  });

  it("replaces a text that is in more than one block", async ({
    setupEditor,
  }) => {
    const { editor, read, edit } = await setup(setupEditor);
    await read();

    await edit({
      old: "First paragraph.\n\nSecond paragraph.",
      new: "One paragraph.",
      reason: "",
    });

    expect(textsOf(editor.document)).toEqual(["Title", "One paragraph."]);
  });

  it("removes a table row that the agent gives without its line break: the table stays one table", async ({
    setupEditor,
  }) => {
    const { editor, read, edit } = await setup(setupEditor, tableDocument);
    const { markdown } = await read();

    // A model often gives the text of a line without its line break. An
    // empty line in the place of the row would end the table.
    const result = await edit({
      old: lineWith(markdown, "Free"),
      new: "",
      reason: "",
    });

    expect(valid(result).changed).toBe(true);
    expect(editor.document.map((block) => block.type)).toEqual([
      "paragraph",
      "table",
      "paragraph",
    ]);
    expect(rowsOf(editor)).toEqual([
      ["Plan", "Price"],
      ["Team", "12 euros"],
      ["Business", "40 euros"],
    ]);
  });

  it("removes the last row of a table, and a line of code, with their line breaks", async ({
    setupEditor,
  }) => {
    const table = await setup(setupEditor, tableDocument);
    const { markdown } = await table.read();
    await table.edit({
      old: lineWith(markdown, "Business"),
      new: "",
      reason: "",
    });
    expect(rowsOf(table.editor)).toEqual([
      ["Plan", "Price"],
      ["Free", "0 euros"],
      ["Team", "12 euros"],
    ]);
    expect(table.editor.document).toHaveLength(3);

    const code = await setup(setupEditor, codeDocument);
    await code.read();
    await code.edit({ old: "const b = 2;", new: "", reason: "" });
    // No empty line stays in the code.
    expect(textsOf(code.editor.document)).toEqual([
      "const a = 1;\nconst c = 3;",
    ]);
  });

  it("removes only the text for a text that is a part of a line, and for a text with its line break", async ({
    setupEditor,
  }) => {
    const { editor, read, edit } = await setup(setupEditor, codeDocument);
    await read();

    await edit({ old: " = 2", new: "", reason: "" });
    await edit({ old: "const a = 1;\n", new: "", reason: "" });

    expect(textsOf(editor.document)).toEqual(["const b;\nconst c = 3;"]);
  });

  it("writes an empty line if the agent gives one in its new text", async ({
    setupEditor,
  }) => {
    const { editor, read, edit } = await setup(setupEditor, codeDocument);
    await read();

    await edit({ old: "const b = 2;\n", new: "\n", reason: "" });

    expect(textsOf(editor.document)).toEqual(["const a = 1;\n\nconst c = 3;"]);
  });

  it("gives an error if the text is not in the document", async ({
    setupEditor,
  }) => {
    const { editor, read, edit } = await setup(setupEditor);
    await read();
    const before = editor.document;

    const output = await edit({ old: "Third paragraph.", new: "", reason: "" });

    expect(output).toEqual({ error: "not-found" });
    expect(editor.document).toEqual(before);
  });

  it("gives an error if the text is in the document more than one time", async ({
    setupEditor,
  }) => {
    const { editor, read, edit } = await setup(setupEditor);
    await read();
    const before = editor.document;

    const output = await edit({ old: "paragraph", new: "block", reason: "" });

    expect(output).toEqual({ error: "not-unique", count: 2 });
    expect(editor.document).toEqual(before);
  });

  it("gives an error for an empty text: it finds nothing", async ({
    setupEditor,
  }) => {
    const { read, edit } = await setup(setupEditor);
    await read();

    expect(await edit({ old: "", new: "A start. ", reason: "" })).toEqual({
      error: "not-found",
    });
  });

  it("gives an error if a user changed the document after the read of the agent, also for a text that the user did not change", async ({
    setupEditor,
  }) => {
    const { editor, read, edit } = await setup(setupEditor);
    await read();
    editor.updateBlock("p2", { content: "A user changed this." });
    const before = editor.document;

    const output = await edit({ old: "Title", new: "A new title", reason: "" });

    // The output shows the agent the document as it is now.
    expect(output).toEqual({
      error: "document-changed",
      markdown: "# Title\n\nFirst paragraph.\n\nA user changed this.\n",
      documentHash: hashText(
        "# Title\n\nFirst paragraph.\n\nA user changed this.\n",
      ),
    });
    expect(editor.document).toEqual(before);
  });

  it("applies after a refused edit without a new read: the refusal showed the document", async ({
    setupEditor,
  }) => {
    const { editor, read, edit } = await setup(setupEditor);
    await read();
    editor.updateBlock("p2", { content: "A user changed this." });
    await edit({ old: "Title", new: "A new title", reason: "" });

    const output = await edit({ old: "Title", new: "A new title", reason: "" });

    expect(output).toMatchObject({ changed: true });
    expect(textsOf(editor.document)).toEqual([
      "A new title",
      "First paragraph.",
      "A user changed this.",
    ]);
  });

  it("gives an error if the agent did not read the document in this run", async ({
    setupEditor,
  }) => {
    const { edit } = await setup(setupEditor);

    const output = await edit({ old: "Title", new: "A new title", reason: "" });

    expect(output).toEqual({
      error: "document-changed",
      markdown: TEST_MARKDOWN,
      documentHash: hashText(TEST_MARKDOWN),
    });
  });
});

describe("replaceRange", () => {
  it("replaces the text from `from` to `to`, with these two texts", async ({
    setupEditor,
  }) => {
    const { editor, read, replace } = await setup(setupEditor);
    await read();

    // The document has "paragraph." two times, and one time after "Second":
    // the tool looks for `to` only from `from` on.
    const output = await replace({
      from: "Second",
      to: "paragraph.",
      new: "A new second paragraph.",
      reason: "Write the second paragraph again.",
    });

    expect(output).toEqual({
      changed: true,
      notes: [],
      documentHash: hashText(
        "# Title\n\nFirst paragraph.\n\nA new second paragraph.\n",
      ),
    });
    expect(textsOf(editor.document)).toEqual([
      "Title",
      "First paragraph.",
      "A new second paragraph.",
    ]);
  });

  it("replaces a range that is in more than one block", async ({
    setupEditor,
  }) => {
    const { editor, read, replace } = await setup(setupEditor);
    await read();

    await replace({
      from: "First",
      to: "Second paragraph.",
      new: "One paragraph.",
      reason: "",
    });

    expect(textsOf(editor.document)).toEqual(["Title", "One paragraph."]);
  });

  it("removes a range of full lines with their line break: two rows of a table", async ({
    setupEditor,
  }) => {
    const { editor, read, replace } = await setup(setupEditor, tableDocument);
    const { markdown } = await read();
    const last = lineWith(markdown, "Team");

    // The range is from the start of the row "Free" to the end of the row
    // "Team", without the line break after it.
    const result = await replace({
      from: lineWith(markdown, "Free").slice(0, 6),
      to: last.slice(-12),
      new: "",
      reason: "",
    });

    expect(valid(result).changed).toBe(true);
    expect(rowsOf(editor)).toEqual([
      ["Plan", "Price"],
      ["Business", "40 euros"],
    ]);
    expect(editor.document).toHaveLength(3);
  });

  it("replaces the one text that the agent gives as `from` and as `to`", async ({
    setupEditor,
  }) => {
    const { editor, read, replace } = await setup(setupEditor);
    await read();

    const result = await replace({
      from: "Second paragraph.",
      to: "Second paragraph.",
      new: "A new second paragraph.",
      reason: "",
    });

    expect(valid(result).changed).toBe(true);
    expect(textsOf(editor.document)).toEqual([
      "Title",
      "First paragraph.",
      "A new second paragraph.",
    ]);
  });

  it("replaces a range whose `to` is the last line of `from`: two rows of a table change places", async ({
    setupEditor,
  }) => {
    const { editor, read, replace } = await setup(setupEditor, tableDocument);
    const { markdown } = await read();
    const free = lineWith(markdown, "Free");
    const team = lineWith(markdown, "Team");

    const result = await replace({
      from: `${free}\n${team}`,
      to: team,
      new: `${team}\n${free}`,
      reason: "",
    });

    expect(valid(result).changed).toBe(true);
    expect(rowsOf(editor)).toEqual([
      ["Plan", "Price"],
      ["Team", "12 euros"],
      ["Free", "0 euros"],
      ["Business", "40 euros"],
    ]);
  });

  it("replaces a range whose `to` starts in `from` and ends after it", async ({
    setupEditor,
  }) => {
    const { editor, read, replace } = await setup(setupEditor);
    await read();

    const result = await replace({
      from: "First paragraph.\n\nSecond",
      to: "Second paragraph.",
      new: "One paragraph.",
      reason: "",
    });

    expect(valid(result).changed).toBe(true);
    expect(textsOf(editor.document)).toEqual(["Title", "One paragraph."]);
  });

  it("gives an error if `from` or `to` is not in the document", async ({
    setupEditor,
  }) => {
    const { editor, read, replace } = await setup(setupEditor);
    await read();
    const before = editor.document;

    expect(
      await replace({ from: "Third", to: "paragraph.", new: "", reason: "" }),
    ).toEqual({ error: "not-found", field: "from" });
    // "Title" is in the document, but before "Second".
    expect(
      await replace({ from: "Second", to: "Title", new: "", reason: "" }),
    ).toEqual({ error: "not-found", field: "to" });
    // "First" is in `from`, but it is not the end of `from`.
    expect(
      await replace({
        from: "First paragraph.",
        to: "First",
        new: "",
        reason: "",
      }),
    ).toEqual({ error: "not-found", field: "to" });
    expect(editor.document).toEqual(before);
  });

  it("gives an error if `from` is in the document more than one time, or `to` from `from` on", async ({
    setupEditor,
  }) => {
    const { editor, read, replace } = await setup(setupEditor);
    await read();
    const before = editor.document;

    expect(
      await replace({ from: "paragraph", to: ".", new: "", reason: "" }),
    ).toEqual({ error: "not-unique", field: "from", count: 2 });
    expect(
      await replace({ from: "Title", to: "paragraph.", new: "", reason: "" }),
    ).toEqual({ error: "not-unique", field: "to", count: 2 });
    // One "paragraph." overlaps the end of `from`, and one is after it: the
    // range is not clear.
    expect(
      await replace({
        from: "First para",
        to: "paragraph.",
        new: "",
        reason: "",
      }),
    ).toEqual({ error: "not-unique", field: "to", count: 2 });
    expect(editor.document).toEqual(before);
  });

  it("gives an error if a user changed the document after the read of the agent", async ({
    setupEditor,
  }) => {
    const { editor, read, replace } = await setup(setupEditor);
    await read();
    editor.updateBlock("title", { content: "A user changed this." });
    const before = editor.document;

    const output = await replace({
      from: "First",
      to: "paragraph.",
      new: "One.",
      reason: "",
    });

    expect(output).toEqual({
      error: "document-changed",
      markdown:
        "# A user changed this.\n\nFirst paragraph.\n\nSecond paragraph.\n",
      documentHash: hashText(
        "# A user changed this.\n\nFirst paragraph.\n\nSecond paragraph.\n",
      ),
    });
    expect(editor.document).toEqual(before);
  });
});

describe("the tool calls of one run", () => {
  it("apply in sequence without a new read: the agent knows its own changes", async ({
    setupEditor,
  }) => {
    const { editor, read, edit, write, replace } = await setup(setupEditor);
    await read();
    await edit({ old: "First paragraph.", new: "One.", reason: "" });
    await write({ markdown: "# Title\n\nOne.\n\nTwo.\n", reason: "" });
    await replace({ from: "Tw", to: "o.", new: "Three.", reason: "" });

    const output = await edit({ old: "Three.", new: "Four.", reason: "" });

    expect(output).toMatchObject({ changed: true });
    expect(textsOf(editor.document)).toEqual(["Title", "One.", "Four."]);
  });
});

describe("the implementation of a tool", () => {
  it("does not change the editor: it returns the operations of its change, with the reason", async ({
    setupEditor,
  }) => {
    const { editor } = await setup(setupEditor);
    const before = editor.document;

    const result = markdownTools.writeDocument(
      editor,
      {
        markdown: "# Title\n\nFirst paragraph, changed.\n\nSecond paragraph.\n",
        reason: "Change the first paragraph.",
      },
      // The messages of the run: the agent read the document.
      messagesOf([
        {
          toolName: "readDocument",
          input: {},
          output: {
            markdown: "# Title\n\nFirst paragraph.\n\nSecond paragraph.\n",
            documentHash: hashText(
              "# Title\n\nFirst paragraph.\n\nSecond paragraph.\n",
            ),
          },
        },
      ]),
    );

    expect(editor.document).toEqual(before);
    expect(result.change).toMatchObject({
      reason: "Change the first paragraph.",
      operations: [{ type: "update", id: "p1" }],
    });
  });

  it("keeps no state: a run continues from its log in a different place, as after a reload", async ({
    setupEditor,
  }) => {
    const { editor, log, read, write } = await setup(setupEditor);
    await read();
    await write({ markdown: "# Title\n\nOne.\n", reason: "" });

    // The same editor and a copy of the log, as from the saved messages of
    // a chat.
    const resumed = startRun(editor, JSON.parse(JSON.stringify(log)) as Log);
    const output = await resumed.write({
      markdown: "# Title\n\nOne.\n\nTwo.\n",
      reason: "",
    });

    expect(output).toMatchObject({ changed: true });
    expect(textsOf(editor.document)).toEqual(["Title", "One.", "Two."]);
  });
});

describe("the base as the target", () => {
  it("applies the change of a tool call as one transaction: one undo reverts it", async ({
    setupEditor,
  }) => {
    // The undo of an editor needs its view.
    const { editor } = await setupEditor({
      mountType: "dom",
      initialContent: testDocument,
      trailingBlock: false,
    });
    const { read, write } = startRun(editor);
    await read();
    // A change with more than one operation.
    await write({ markdown: "# Title\n\nOne.\n", reason: "" });
    expect(textsOf(editor.document)).toEqual(["Title", "One."]);

    editor.undo();

    expect(textsOf(editor.document)).toEqual([
      "Title",
      "First paragraph.",
      "Second paragraph.",
    ]);
  });
});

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
            data: { markdown: "# Title\n", documentHash: "read" },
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
            data: { markdown: "# Title\n", documentHash: "read" },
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
            output: { markdown: "# Title\n", documentHash: "read" },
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
