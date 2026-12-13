import type { DataUIPart, TextPart } from "ai";

import type { DocumentAgentDataTypes } from "../../definitions/index.js";

// The texts that the model gets for the data parts of a request, with the
// markdown toolkit. The data parts are the same for each toolkit (see
// `documentAgentDataSchemas`), and the texts are a part of the toolkit, as
// its instructions: the read imitates a call of its tool `readDocument`.

/**
 * The text that the model gets for a data part of the document agent, with
 * the markdown toolkit (`convertDataPart` of `markdownToolkitDefinition`).
 * The data is valid: a chat route checks the messages with
 * `documentAgentDataSchemas` before this step.
 *
 * @internal
 */
export function convertMarkdownDataPart(
  part: DataUIPart<DocumentAgentDataTypes>,
): TextPart {
  // Each data type has a case: for a new data type, the compiler refuses
  // this function until it has a text for the model.
  switch (part.type) {
    case "data-selection":
      return { type: "text", text: selectionText(part.data) };
    case "data-document":
      return { type: "text", text: readText(part.data) };
  }
}

/**
 * The text that gives the agent the read of the editor: the form of a call
 * of `readDocument` with its result, and the same markdown as the result of
 * a call of the model (see `toModelOutput` of `readDocument`).
 *
 * Decided from the evals of 9 December 2026 (see "The read of the editor as
 * text" in `evals/EXPERIMENTS.md`): this text in the message of the user
 * passed as many trials as a call of `readDocument` in a message of the
 * agent, or more, on three models.
 */
function readText(read: DocumentAgentDataTypes["document"]): string {
  return [
    "Called the readDocument tool with the following input: {}",
    "Result of calling the readDocument tool:",
    read.source,
  ].join("\n");
}

/** The text that tells the agent the selection, with each text in quotes (JSON strings). */
// YED: we'll need evals for this
function selectionText(selected: DocumentAgentDataTypes["selection"]): string {
  switch (selected.type) {
    case "text":
      return [
        "The user selected a text of the document for this request. The request is about this text, unless it says otherwise.",
        // YED: do we need both selected text and markdown of blocks?
        // YED: do we need the full text of the selection, or just a unique "anchor" (start of selected md....end of selected md)
        `The selected text: ${JSON.stringify(selected.text)}`,
        `The markdown of its blocks: ${JSON.stringify(selected.source)}`,
      ].join("\n");
    case "cursor":
      return [
        "The cursor of the user is in a block of the document. If the request is about a place in the document, it is about this place.",
        // YED: same questions as above
        `The markdown of the block: ${JSON.stringify(selected.source)}`,
        `The text of the block before the cursor: ${JSON.stringify(selected.textBefore)}`,
      ].join("\n");
    case "emptyBlock":
      return emptyBlockText(selected.before, selected.after);
  }
}

/**
 * The text that tells the agent the place of a cursor in an empty block,
 * with the markdown of the blocks around it (`undefined` at the start or
 * the end of the document).
 *
 * Measured on 13 December 2026 (see "The place of a cursor in an empty
 * block" in `evals/EXPERIMENTS.md`): with this text, the cases with a
 * cursor passed 50 of 54 trials on three models. Without it, 26 of 54.
 */
function emptyBlockText(
  before: string | undefined,
  after: string | undefined,
): string {
  const lines = [
    "The cursor of the user is in an empty block of the document. The markdown does not show an empty block. If the request is about a place in the document, it is about the place of this empty block.",
  ];
  if (before === undefined) {
    lines.push("The empty block is at the start of the document.");
  } else {
    lines.push(
      `The markdown of the block before the empty block: ${JSON.stringify(before)}`,
    );
  }
  if (after === undefined) {
    lines.push("The empty block is at the end of the document.");
  } else {
    lines.push(
      `The markdown of the block after the empty block: ${JSON.stringify(after)}`,
    );
  }
  return lines.join("\n");
}
