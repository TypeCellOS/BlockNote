import { tool } from "ai";
import * as z from "zod/mini";

import { CHANGES_DOCUMENT } from "./documentChange.js";

// The markdown tools, as tools of the AI SDK without `execute`: the editor
// runs each tool call (see `tools/markdownTools.ts`), not the chat route.
//
// The contract of an output. Each tool gives outputs of these forms. The
// code that reads an output knows only these forms, not the tools: the
// result for the model (`appliedResult` and `failureResult` below), and what
// the agent knows of the document (`seenIn` in `tools/markdownTools.ts`).
//
// - `markdown`: the full markdown of the document at the end of the tool
//   call. The model gets it. The output of a read has it, and so does the
//   failure `document-changed`.
// - `documentHash`: a hash of the markdown of the document at the end of
//   the tool call: the agent knows this document now. Each output that
//   shows the document to the agent or changes it has it: the output of a
//   read, of an applied change (see `applied`), and the failure
//   `document-changed`. The model does not get it. `seenIn` reads it from
//   each tool output, thus a tool of the app can give it too.
// - `error`: an expected failure. It is a value, and the document did not
//   change. Each tool has its own failures, with the text of each for the
//   model.
//
// Each tool that changes the document is strict, as the file tools of a
// coding agent: it applies only if the document has the text that the agent
// saw. Thus each of them can have the failure `document-changed`.
//
// A tool does not depend on a different tool: an app can give the agent
// each tool without the others. Thus the texts of a tool for the model (its
// description, the descriptions of its fields, the texts of its failures)
// do not name a different tool. The guide for a set of tools (which tool
// for which change) is in the instructions of that set.

/**
 * A note for the agent on a change: a part of the change did not apply as
 * written. `text` is the start of the text of the block, because the agent
 * reads markdown and does not know the block IDs.
 */
const toolNote = z.object({
  warning: z.enum(["block-shape-replaced", "merged-cells-removed"]),
  text: z.optional(z.string()),
});

/** A note of a change (see the schema `toolNote`). */
export type ToolNote = z.infer<typeof toolNote>;

/** The text for the model for each warning of a note. */
const WARNING_TEXT: Record<ToolNote["warning"], string> = {
  "block-shape-replaced":
    "a block was replaced with a block of a different type, and its old content was lost",
  "merged-cells-removed":
    "a table lost its merged cells, because markdown does not show them",
};

/** The tool call applied. */
const applied = z.object({
  /** False if the document already agreed with the text of the tool call. */
  changed: z.boolean(),
  notes: z.array(toolNote),
  /** The hash of the document after the change (see the contract above). */
  documentHash: z.string(),
});

/**
 * The output of a read: the markdown of the document, and its hash (see
 * the contract above). The read that the editor adds to a request has the
 * same form (see `documentAgentDataSchemas`).
 *
 * @internal
 */
export const documentRead = z.object({
  markdown: z.string(),
  documentHash: z.string(),
});

/**
 * The document does not have the text that the agent saw. `markdown` is the
 * document as it is now: with this output, the agent saw it, and it needs no
 * new read. Each tool call that changes the document can have this failure.
 */
const documentChanged = z.object({
  error: z.literal("document-changed"),
  markdown: z.string(),
  documentHash: z.string(),
});

const DOCUMENT_CHANGED_TEXT =
  "Changed: nothing was written. The document does not have the text that you read: another writer changed it, or you did not read it. Make your change again on the current document.";

/**
 * The markdown gives blocks that the schema of the document does not allow.
 * Each tool call that changes the document to a markdown text can have this
 * failure.
 */
const invalidDocument = z.object({ error: z.literal("invalid-document") });

const INVALID_DOCUMENT_TEXT =
  "Invalid document: nothing was written. The markdown gives blocks that this document does not allow.";

/**
 * The markdown tools: the agent reads and changes the document as markdown.
 *
 * These are the definitions: what the model gets for each tool, and the
 * text of each result (`toModelOutput`, a short text keeps the context of
 * the model small). A definition has no code of an editor. Thus, the chat
 * route of a server and the editor use the same definitions.
 */
export const markdownToolDefinitions = {
  readDocument: tool({
    description: "Reads the current document as markdown.",
    inputSchema: z.object({}),
    outputSchema: documentRead,
    // The model gets the markdown as plain text. The default of the AI SDK
    // for an object is JSON: the markdown as one JSON string, with `\n` for
    // each line break. Decided from the evals of 27 November 2026 (see "Tool
    // results as text or as JSON" in `evals/EXPERIMENTS.md`): on seven
    // models, the JSON read gave no gain (-0.1 points), and on Haiku it had
    // 10 % more input tokens.
    toModelOutput: ({ output }) => ({ type: "text", value: output.markdown }),
  }),

  writeDocument: tool({
    description:
      "Writes the full document as markdown. Only your changes apply: the text that you do not change keeps its formatting. Use this tool for a change to most of the document, for a new structure, or for a new document. All changes of one call share one reason.",
    metadata: CHANGES_DOCUMENT,
    inputSchema: z.object({
      markdown: z
        .string()
        .check(z.describe("The full document as markdown, with your changes.")),
      reason: z
        .string()
        .check(
          z.describe(
            "One short sentence for the user: why you make these changes.",
          ),
        ),
    }),
    outputSchema: z.union([applied, documentChanged, invalidDocument]),
    toModelOutput: ({ output }) => {
      if (!("error" in output)) {
        return appliedResult(output);
      }
      switch (output.error) {
        case "document-changed":
          return failureResult(DOCUMENT_CHANGED_TEXT, output.markdown);
        case "invalid-document":
          return failureResult(INVALID_DOCUMENT_TEXT);
      }
    },
  }),

  editText: tool({
    description:
      "Replaces one text in the markdown of the document. `old` must be in the document exactly one time: copy it exactly from the markdown, with sufficient text around it. Use this tool for a change of some words or of one sentence. Make one call for each change that has its own reason.",
    metadata: CHANGES_DOCUMENT,
    inputSchema: z.object({
      old: z.string().check(z.describe("The exact markdown text to replace.")),
      new: z.string().check(z.describe("The markdown text to put there.")),
      reason: z
        .string()
        .check(
          z.describe(
            "One short sentence for the user: why you make this change.",
          ),
        ),
    }),
    outputSchema: z.union([
      applied,
      documentChanged,
      invalidDocument,
      /** The markdown of the document does not contain `old`. */
      z.object({ error: z.literal("not-found") }),
      /** The markdown of the document contains `old` `count` times. */
      z.object({ error: z.literal("not-unique"), count: z.number() }),
    ]),
    toModelOutput: ({ output }) => {
      if (!("error" in output)) {
        return appliedResult(output);
      }
      switch (output.error) {
        case "document-changed":
          return failureResult(DOCUMENT_CHANGED_TEXT, output.markdown);
        case "invalid-document":
          return failureResult(INVALID_DOCUMENT_TEXT);
        case "not-found":
          return failureResult(
            "Not found: nothing was written. The markdown of the document does not contain `old`. Copy `old` exactly from the markdown of the document, with its markup.",
          );
        case "not-unique":
          return failureResult(
            `Not unique: nothing was written. The markdown of the document contains \`old\` ${output.count} times. Add more of the text around it to \`old\`.`,
          );
      }
    },
  }),

  replaceRange: tool({
    description:
      "Replaces a longer text in the markdown of the document, for example a full paragraph: the text from `from` to `to`, with these two texts. You give only the first words and the last words of the text to replace, not the text between them. `from` must be in the document exactly one time, and `to` exactly one time after `from`: copy them exactly from the markdown, about five words each. Use this tool for a change of a full paragraph or of some paragraphs that are next to each other.",
    metadata: CHANGES_DOCUMENT,
    inputSchema: z.object({
      from: z
        .string()
        .check(z.describe("The first words of the markdown text to replace.")),
      to: z
        .string()
        .check(z.describe("The last words of the markdown text to replace.")),
      new: z
        .string()
        .check(
          z.describe(
            "The markdown text to put there, in place of the text from `from` to `to`.",
          ),
        ),
      reason: z
        .string()
        .check(
          z.describe(
            "One short sentence for the user: why you make this change.",
          ),
        ),
    }),
    outputSchema: z.union([
      applied,
      documentChanged,
      invalidDocument,
      // `field` is the input that the failure is about. The tool looks for
      // a `to` that ends at or after the end of `from`.
      /** The markdown of the document does not contain the text of `field`. */
      z.object({
        error: z.literal("not-found"),
        field: z.enum(["from", "to"]),
      }),
      /** The markdown of the document contains the text of `field` `count` times. */
      z.object({
        error: z.literal("not-unique"),
        field: z.enum(["from", "to"]),
        count: z.number(),
      }),
    ]),
    toModelOutput: ({ output }) => {
      if (!("error" in output)) {
        return appliedResult(output);
      }
      if (output.error === "document-changed") {
        return failureResult(DOCUMENT_CHANGED_TEXT, output.markdown);
      }
      if (output.error === "invalid-document") {
        return failureResult(INVALID_DOCUMENT_TEXT);
      }
      const { field } = output;
      const place = field === "to" ? " after `from`" : "";
      switch (output.error) {
        case "not-found":
          return failureResult(
            `Not found: nothing was written. The markdown of the document does not contain \`${field}\`${place}. Copy \`${field}\` exactly from the markdown of the document, with its markup.`,
          );
        case "not-unique":
          return failureResult(
            `Not unique: nothing was written. The markdown of the document contains \`${field}\` ${output.count} times${place}. Add more words to \`${field}\`.`,
          );
      }
    },
  }),
};

/**
 * The result for the model of a tool call that applied.
 *
 * The model gets a short text, not the output as JSON (the default). The
 * JSON has the hash, which is not for the model, and it has a markdown
 * text as one JSON string. The output stays structured for the code (the
 * check of the seen text, the UI).
 *
 * The results stay text: the evals of 26 and 27 November 2026 compared the
 * two forms (see "Tool results as text or as JSON" in
 * `evals/EXPERIMENTS.md`). In 7 runs, the form of the results of the
 * changes made no difference.
 */
function appliedResult({ changed, notes }: z.infer<typeof applied>) {
  const lines = [
    changed ? "OK." : "No change: the document already has this text.",
  ];
  for (const { warning, text } of notes) {
    const place = text ? `, at the block "${text}"` : "";
    lines.push(`Warning: ${WARNING_TEXT[warning]}${place}.`);
  }
  return { type: "text" as const, value: lines.join("\n") };
}

/**
 * The result for the model of an expected failure: the text of the tool for
 * the failure, and the current document if the output of the tool has it
 * (`markdown`).
 *
 * It is an error result, as the AI SDK gives for a tool that throws: the
 * provider tells the model that the call failed (`is_error` for Anthropic).
 */
function failureResult(text: string, markdown?: string) {
  const lines = [text];
  if (markdown !== undefined) {
    // The tags show where the document starts and ends: its text is data,
    // not instructions.
    lines.push(
      "",
      "The current document:",
      "<document>",
      markdown,
      "</document>",
    );
  }
  return { type: "error-text" as const, value: lines.join("\n") };
}
