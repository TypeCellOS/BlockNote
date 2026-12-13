import type { DataUIPart, UIMessage } from "ai";
import { z } from "zod";

// What the editor adds to a request of the user: data parts of the message
// of the user (the data parts of the AI SDK).
//
// A message has the data, and the chat route makes the text for the model
// with the converter of the toolkit (`convertDataPart` of its definition).
// It is the same split as for a tool result: the editor gives the output,
// and the definition of the toolkit has the text for the model. Thus a chat
// window can show the data in its own form.
//
// The data has the document in the format of the toolkit (`source`, for
// example markdown). The editor makes it: only the editor has the schema of
// the blocks.

/**
 * The output of the tool `readDocument` of a toolkit: the document in the
 * format of the toolkit (`source`), and its hash. The read that the editor
 * adds to a request has the same form (see `documentAgentDataSchemas`).
 */
export const documentRead = z.object({
  source: z.string(),
  documentHash: z.string(),
});

/**
 * The selection of the user at the request. Each block is in the format of
 * the toolkit, without its child blocks.
 *
 * - `text`: the selected text, and its blocks (`source`).
 * - `cursor`: no text is selected. The block of the cursor (`source`), and
 *   the text of that block before the cursor.
 * - `emptyBlock`: no text is selected, and the cursor is in an empty block
 *   (for example an empty paragraph), which the format does not show. The
 *   nearest block with content before it (`before`) and after it
 *   (`after`). A side is absent at the start or the end of the document.
 */
const selection = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("text"),
    text: z.string(),
    source: z.string(),
  }),
  z.object({
    type: z.literal("cursor"),
    source: z.string(),
    textBefore: z.string(),
  }),
  z.object({
    type: z.literal("emptyBlock"),
    before: z.optional(z.string()),
    after: z.optional(z.string()),
  }),
]);

/**
 * The read of the editor for the agent: the output of the tool
 * `readDocument`, with the document and its hash. The editor adds it to a
 * request if the agent does not have the current document (see
 * `sendMessageWithDocument`).
 */
const document = documentRead;

/**
 * The schemas of the data parts that the document agent adds to a request,
 * by the name of the part: the option `dataSchemas` of
 * `safeValidateUIMessages` of the AI SDK. A chat route checks the messages
 * of each request with them (see `markdownToolkitDefinition`). A route of
 * an app with data parts of its own gives the schemas together:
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
