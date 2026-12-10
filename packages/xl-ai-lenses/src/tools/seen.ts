import { isToolUIPart, type UIMessage } from "ai";

import { isDocumentPart } from "../definitions/index.js";

/**
 * What the agent of a run knows of the document, from the messages of the
 * run: a hash of the document that the agent has, or `undefined` if the
 * agent did not see the document in this run. A change of another writer is
 * not in it until the agent sees the document again.
 *
 * The agent sees the document in the output of a tool call, and in the
 * read that the editor adds to a request (`isDocumentPart`). The function
 * knows no tool: it reads the field `documentHash` of each tool output (see
 * the contract of an output in `markdown/definitions/markdownTools.ts`).
 * Thus a tool of the app can give it too. A wrong hash is safe: the editor then sends a
 * new read, and a change of the agent fails with `document-changed`, which
 * shows the agent the current text.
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
 * the document, or `undefined` if the part shows nothing of the document.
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
