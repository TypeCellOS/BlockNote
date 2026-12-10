import type { ToolUIPart } from "ai";
import { describe, expect } from "vite-plus/test";

import { markdownToolDefinitions } from "../markdown/definitions/index.js";
import { CHANGES_DOCUMENT, isDocumentChange } from "./documentChange.js";

/** A call of a tool while the model writes its input, with the metadata of the tool. */
function call(toolMetadata: ToolUIPart["toolMetadata"]): ToolUIPart {
  return {
    type: "tool-editText",
    toolCallId: "call-1",
    state: "input-streaming",
    input: undefined,
    toolMetadata,
  };
}

describe("CHANGES_DOCUMENT", () => {
  it("marks each markdown tool that changes the document, and not the read", () => {
    const { readDocument, ...changes } = markdownToolDefinitions;

    expect(readDocument.metadata).toBeUndefined();
    for (const definition of Object.values(changes)) {
      expect(definition.metadata).toEqual(CHANGES_DOCUMENT);
    }
  });
});

describe("isDocumentChange", () => {
  it("is true only for a call of a tool with the mark", () => {
    expect(isDocumentChange(call(CHANGES_DOCUMENT))).toBe(true);
    expect(isDocumentChange(call(undefined))).toBe(false);
  });
});
