import type { BlockNoteEditor } from "@blocknote/core";
import {
  computeOperations,
  getDocumentText,
  type LensBlock,
  markdownFormat,
} from "@blocknote/xl-ai/text-lens";
import { isToolUIPart, type UIMessage } from "ai";

import {
  isDocumentPart,
  markdownToolDefinitions,
} from "../definitions/index.js";
import { hashText } from "./hash.js";
import { warningNotes } from "./notes.js";
import type { ToolImplementations } from "./tool.js";

/**
 * The implementations of the markdown tools (see `markdownToolDefinitions`):
 * the agent reads and changes the document as markdown, through the text
 * lens.
 *
 * The agent sends no version. Each tool call that changes the document is
 * strict, as the file tools of a coding agent: it applies only if the
 * document has the text that the agent saw. Else it is an expected failure,
 * and its output has the current text. What the agent saw is in the
 * messages of the run (see {@link seenIn}).
 */
export const markdownTools: ToolImplementations<
  typeof markdownToolDefinitions
> = {
  /** Reads the document as markdown. After this call, the agent saw this text. */
  readDocument(editor) {
    const markdown = getDocumentText(editor, markdownFormat);
    return { output: { markdown, documentHash: hashText(markdown) } };
  },

  /**
   * Writes the full document. Only the changes of the markdown apply: the
   * lens keeps the data that markdown does not show.
   */
  writeDocument(editor, { markdown, reason }, messages) {
    const document = seenDocument(editor, messages);
    if (document.error !== undefined) {
      return { output: document };
    }
    return changeTo(editor, document.current, markdown, reason);
  },

  /**
   * Replaces one text in the markdown of the document, as the edit tool of
   * a coding agent does. `old` must be in the markdown exactly one time.
   */
  editText(editor, { old, new: replacement, reason }, messages) {
    const document = seenDocument(editor, messages);
    if (document.error !== undefined) {
      return { output: document };
    }
    const { current } = document;
    const found = findOnce(current, old);
    if (found.error !== undefined) {
      return { output: found };
    }
    const range = replacedRange(
      current,
      { start: found.index, end: found.index + old.length },
      replacement,
    );
    const edited =
      current.slice(0, range.start) + replacement + current.slice(range.end);
    return changeTo(editor, current, edited, reason);
  },

  /**
   * Replaces a range of the markdown of the document: the text from `from`
   * to `to`, with these two texts. The agent gives only the first words and
   * the last words of the range. Thus, a change of a full paragraph needs
   * about the output of the new paragraph, not also the old text.
   *
   * `from` must be in the markdown exactly one time, and `to` exactly one
   * time from the end of `from` on (see {@link findRange}): a range that is
   * not the range of the agent would remove text without a warning.
   */
  replaceRange(editor, { from, to, new: replacement, reason }, messages) {
    const document = seenDocument(editor, messages);
    if (document.error !== undefined) {
      return { output: document };
    }
    const { current } = document;
    const found = findRange(current, from, to);
    if (found.error !== undefined) {
      return { output: found };
    }
    const range = replacedRange(current, found, replacement);
    const edited =
      current.slice(0, range.start) + replacement + current.slice(range.end);
    return changeTo(editor, current, edited, reason);
  },
};

/**
 * What the agent of a run knows of the document, from the messages of the
 * run: a hash of the markdown that the agent has, or `undefined` if the
 * agent did not see the document in this run. A change of another writer is
 * not in it until the agent sees the document again.
 *
 * The agent sees the document in the output of a tool call, and in the
 * read that the editor adds to a request (`isDocumentPart`). The function
 * knows no tool: it reads the field `documentHash` of each tool output (see
 * the contract of an output in `definitions/markdownTools.ts`). Thus a tool
 * of the app can give it too. A wrong hash is safe: the editor then sends a
 * new read, and a change of the agent fails with `document-changed`, which
 * shows the agent the current text.
 *
 * @internal
 */
export function seenIn(messages: readonly UIMessage[]): string | undefined {
  const parts = messages.flatMap((message) => message.parts);
  for (let index = parts.length - 1; index >= 0; index--) {
    const seen = seenInPart(parts[index]);
    if (seen !== undefined) {
      return seen;
    }
  }
  return undefined;
}

/**
 * What one part of a message shows the agent of the document: the hash of
 * the markdown, or `undefined` if the part shows nothing of the document.
 */
function seenInPart(part: UIMessage["parts"][number]): string | undefined {
  if (isDocumentPart(part)) {
    // The editor gave the agent the document with the request.
    return part.data.documentHash;
  }
  if (
    isToolUIPart(part) &&
    part.state === "output-available" &&
    hasDocumentHash(part.output)
  ) {
    return part.output.documentHash;
  }
  // A different part, a call that has no output, or a failure without the
  // document: the part tells nothing of the document.
  return undefined;
}

/** True for a tool output with the field `documentHash` of the contract. */
function hasDocumentHash(output: unknown): output is { documentHash: string } {
  return (
    typeof output === "object" &&
    output !== null &&
    "documentHash" in output &&
    typeof output.documentHash === "string"
  );
}

/**
 * The check of each tool call that changes the document: the document must
 * have the text that the agent saw. Returns the markdown of the document
 * (`current`), or the failure, which shows the agent the current text.
 *
 * Nothing changes the document between this check and the write of the
 * target.
 */
function seenDocument(
  editor: BlockNoteEditor<any, any, any>,
  messages: readonly UIMessage[],
):
  | { error?: undefined; current: string }
  | { error: "document-changed"; markdown: string; documentHash: string } {
  const current = getDocumentText(editor, markdownFormat);
  const documentHash = hashText(current);
  if (seenIn(messages) !== documentHash) {
    return { error: "document-changed", markdown: current, documentHash };
  }
  return { current };
}

/**
 * The result of a tool call that changes the document to `markdown`.
 * `current` is the markdown of the document now. Only the changes of the
 * markdown apply (see `computeOperations` of the lens).
 */
function changeTo(
  editor: BlockNoteEditor<any, any, any>,
  current: string,
  markdown: string,
  reason: string,
) {
  const before: LensBlock[] = editor.document;
  const change = computeOperations(editor, {
    format: markdownFormat,
    text: markdown,
  });
  if (change.error !== undefined) {
    return { output: change };
  }
  if (change.operations.length === 0) {
    return {
      output: {
        changed: false,
        notes: warningNotes(change.warnings, before, before),
        documentHash: hashText(current),
      },
    };
  }
  return {
    change: { operations: change.operations, reason },
    output: (after: BlockNoteEditor<any, any, any>) => ({
      changed: true,
      notes: warningNotes(change.warnings, before, after.document),
      documentHash: hashText(getDocumentText(after, markdownFormat)),
    }),
  };
}

/**
 * The range of the markdown that an edit replaces: the range of the text
 * that the agent named, with one line break more if the edit removes full
 * lines.
 *
 * An edit that replaces one or more full lines with nothing removes the
 * lines. Some models give such a text without its line break. Then an empty
 * line stays, and in markdown an empty line ends a table or a list: the
 * rows after it become paragraphs, without an error. The range thus takes
 * the line break after the lines, or the one before them for the last
 * lines of the document.
 *
 * A model can still write an empty line on purpose, because this applies
 * only if the new text is empty. It applies inside a code block too.
 *
 * Decided from the evals of 26 November 2026 (see "An edit that removes a
 * full line" in `evals/EXPERIMENTS.md`). Of the edits that remove a full
 * line, the models of Anthropic gave the line break in 51 of 51, and two
 * models of OpenAI in 32 of 119. With this rule, these two models passed
 * the cases that remove a table row or a line of code in 12 of 12 trials,
 * and without it in 2 of 12.
 */
function replacedRange(
  markdown: string,
  range: { start: number; end: number },
  replacement: string,
): { start: number; end: number } {
  const { start, end } = range;
  const text = markdown.slice(start, end);
  const fullLines =
    (start === 0 || markdown[start - 1] === "\n") &&
    (end === markdown.length || markdown[end] === "\n");
  // A text with a line break at its start or end takes it away already.
  const hasLineBreak = text.startsWith("\n") || text.endsWith("\n");
  if (replacement !== "" || !fullLines || hasLineBreak) {
    return range;
  }
  if (end < markdown.length) {
    return { start, end: end + 1 };
  }
  return { start: Math.max(start - 1, 0), end };
}

/**
 * The range of the markdown from `from` to `to`, with these two texts, if
 * the markdown contains `from` exactly one time, and exactly one `to` that
 * ends at or after the end of `from`. A failure names the text that it is
 * about (`field`).
 *
 * The range always contains all of `from`. `to` can be after `from`, or
 * overlap the end of `from`, or be the end of `from`. Some models give the
 * full range as `from` and its last line as `to`, or the same text two
 * times for a range of one line or one paragraph.
 *
 * Decided from the evals of 27 November 2026 (see "The end of a range" in
 * `evals/EXPERIMENTS.md`). Of 1,600 recorded calls, the rule changed no call
 * that applied before. It repaired 141 calls that failed, and in 111 of them
 * the result is the same as the next call of the model, which corrected the
 * failure.
 */
function findRange(
  markdown: string,
  from: string,
  to: string,
):
  | { error?: undefined; start: number; end: number }
  | { error: "not-found"; field: "from" | "to" }
  | { error: "not-unique"; field: "from" | "to"; count: number } {
  const start = findOnce(markdown, from);
  if (start.error !== undefined) {
    return { ...start, field: "from" as const };
  }
  const afterFrom = start.index + from.length;
  // Each `to` that starts here or later ends at or after the end of `from`.
  const searchStart = Math.max(start.index, afterFrom - to.length);
  const end = findOnce(markdown.slice(searchStart), to);
  if (end.error !== undefined) {
    return { ...end, field: "to" as const };
  }
  return { start: start.index, end: searchStart + end.index + to.length };
}

/** The position of `text` in the markdown, if the markdown contains it exactly one time. */
function findOnce(
  markdown: string,
  text: string,
):
  | { error?: undefined; index: number }
  | { error: "not-found" }
  | { error: "not-unique"; count: number } {
  // An empty text finds nothing.
  const count = text === "" ? 0 : markdown.split(text).length - 1;
  if (count === 0) {
    return { error: "not-found" };
  }
  if (count > 1) {
    return { error: "not-unique", count };
  }
  return { index: markdown.indexOf(text) };
}
