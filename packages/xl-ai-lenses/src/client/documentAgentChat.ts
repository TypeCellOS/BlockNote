import type { AbstractChat, DataUIPart, UIMessage } from "ai";

import type { DocumentAgentDataTypes } from "../definitions/index.js";

/**
 * A chat that the document agent can use: a chat whose message type has
 * the data types `DocumentAgentDataTypes`. The editor adds these data
 * parts to a message of the user, and the chat window gets them.
 *
 * The compiler refuses a chat whose message type has no data types, for
 * example `UIMessage<unknown, never, Tools>`. A message type with data
 * types or tools of the app too is correct, and so is an untyped
 * `UIMessage`: its data parts have the data type `unknown`.
 *
 * The rule is a lower bound: the data parts of the document agent must be
 * parts of the message type. TypeScript has no lower bound for a type
 * parameter, thus it is a conditional type, and a chat that does not keep
 * the rule has the type `never`.
 */
export type DocumentAgentChat<Message extends UIMessage> =
  AbstractChat<Message> &
    (DataUIPart<DocumentAgentDataTypes> extends Message["parts"][number]
      ? unknown
      : never);
