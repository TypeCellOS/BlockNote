import type { DataUIPart, TextPart, UIMessage } from "ai";
import { z } from "zod";

import { documentRead } from "./markdownTools.js";

// What the editor adds to a request of the user: data parts of the message
// of the user (the data parts of the AI SDK), and the text that the model
// gets for each of them.
//
// A message has the data, and the chat route makes the text for the model
// (`convertDocumentAgentDataPart`). It is the same split as for a tool result: the
// editor gives the output, and the definition has the text for the model
// (`toModelOutput` in `markdownTools.ts`). Thus each text for the model is
// in this folder, and a chat window can show the data in its own form.
//
// The data has markdown, the format of the tools of the agent. The editor
// makes it: only the editor has the schema of the blocks.

/**
 * The selection of the user at the request: the selected text with the
 * markdown of the blocks that it is in, or, if no text is selected, the
 * markdown of the block of the cursor and the text of that block before
 * the cursor. Each block is without its child blocks.
 */
const selection = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("text"),
    text: z.string(),
    markdown: z.string(),
  }),
  z.object({
    type: z.literal("cursor"),
    markdown: z.string(),
    textBefore: z.string(),
  }),
]);

/**
 * The read of the editor for the agent: the output of the tool
 * `readDocument`, with the markdown of the document and its hash. The
 * editor adds it to a request if the agent does not have the current
 * document (see `sendMessageWithDocument`).
 */
const document = documentRead;

/**
 * The schemas of the data parts that the document agent adds to a request,
 * by the name of the part: the option `dataSchemas` of
 * `safeValidateUIMessages` of the AI SDK. A chat route checks the messages
 * of each request with them (see `markdownToolkit`). A route of an app with
 * data parts of its own gives the schemas together:
 * `{ ...documentAgentDataSchemas, ...appDataSchemas }`.
 *
 * - `selection` (the part `data-selection`): the selection of the user.
 * - `document` (the part `data-document`): the read of the editor for the
 *   agent.
 */
export const documentAgentDataSchemas = { selection, document };

/**
 * The data types of the data parts that the document agent adds to a
 * request: the second type parameter of `UIMessage` of the AI SDK. An app
 * with data types of its own gives the two together:
 * `UIMessage<Metadata, DocumentAgentDataTypes & AppDataTypes, Tools>`.
 */
export type DocumentAgentDataTypes = {
  [Name in keyof typeof documentAgentDataSchemas]: z.infer<
    (typeof documentAgentDataSchemas)[Name]
  >;
};

/**
 * The text that the model gets for a data part of the document agent: the
 * option `convertDataPart` of `convertToModelMessages` of the AI SDK.
 * Without this option, the AI SDK leaves each data part out of the request
 * to the model: the agent then does not know the selection, and does not
 * get the read of the editor.
 *
 * The data is valid: a chat route checks the messages with
 * `documentAgentDataSchemas` before this step (see `markdownToolkit`). The
 * converter of an app with data parts of its own handles its own parts, and
 * gives this function the other parts. In the `default` branch of its
 * `switch`, TypeScript knows that the part is a part of the document agent:
 *
 * ```ts
 * convertDataPart: (part) => {
 *   switch (part.type) {
 *     case "data-progress":
 *       return { type: "text", text: `Progress: ${part.data.percent} %` };
 *     default:
 *       return convertDocumentAgentDataPart(part);
 *   }
 * },
 * ```
 */
export function convertDocumentAgentDataPart(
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

/** A part `data-document`: the read of the editor for the agent. */
export type DocumentPart = DataUIPart<Pick<DocumentAgentDataTypes, "document">>;

/**
 * True for a part `data-document`: the read of the editor for the agent.
 *
 * Throws for such a part whose data is not valid: the editor makes these
 * parts, and the chat route validates them (`documentAgentDataSchemas`).
 */
export function isDocumentPart(
  part: UIMessage["parts"][number],
): part is DocumentPart {
  if (part.type !== "data-document") {
    return false;
  }
  z.parse(documentAgentDataSchemas.document, part.data);
  return true;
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
    read.markdown,
  ].join("\n");
}

/** The text that tells the agent the selection, with each text in quotes (JSON strings). */
// YED: we'll need evals for this
function selectionText(selected: DocumentAgentDataTypes["selection"]): string {
  if (selected.type === "text") {
    return [
      "The user selected a text of the document for this request. The request is about this text, unless it says otherwise.",
      // YED: do we need both selected text and markdown of blocks?
      // YED: do we need the full text of the selection, or just a unique "anchor" (start of selected md....end of selected md)
      `The selected text: ${JSON.stringify(selected.text)}`,
      `The markdown of its blocks: ${JSON.stringify(selected.markdown)}`,
    ].join("\n");
  }
  return [
    "The cursor of the user is in a block of the document. If the request is about a place in the document, it is about this place.",
    // YED: same questions as above
    `The markdown of the block: ${JSON.stringify(selected.markdown)}`,
    `The text of the block before the cursor: ${JSON.stringify(selected.textBefore)}`,
  ].join("\n");
}
