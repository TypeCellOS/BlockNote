import { safeValidateUIMessages } from "ai";
import { describe, expect } from "vite-plus/test";

import { documentAgentDataSchemas, isDocumentPart } from "./dataParts.js";

/** True if the AI SDK accepts a message of the user with these parts (see `documentAgentDataSchemas`). */
async function isValid(parts: unknown[]): Promise<boolean> {
  const validated = await safeValidateUIMessages({
    messages: [{ id: "m1", role: "user", parts }],
    dataSchemas: documentAgentDataSchemas,
  });
  return validated.success;
}

describe("documentAgentDataSchemas", () => {
  it("accept each data part of a request", async () => {
    expect(
      await isValid([
        {
          type: "data-selection",
          data: { type: "text", text: "One", source: "One two." },
        },
        { type: "text", text: "Make it shorter." },
        {
          type: "data-document",
          data: { source: "One two.", documentHash: "a hash" },
        },
      ]),
    ).toBe(true);
  });

  it("accept each form of a selection, also an empty block of the cursor without a block on one side or on both sides", async () => {
    const selections = [
      { type: "text", text: "One", source: "One two." },
      { type: "cursor", source: "One two.", textBefore: "One" },
      { type: "emptyBlock", before: "# Title", after: "One two." },
      { type: "emptyBlock", after: "One two." },
      { type: "emptyBlock" },
    ];

    for (const data of selections) {
      expect(
        await isValid([{ type: "data-selection", data }]),
        JSON.stringify(data),
      ).toBe(true);
    }
  });

  it("refuse a data part with wrong data, and a data part with a different name", async () => {
    const wrong = [
      // A selection without its fields, and with a field of a wrong type.
      { type: "data-selection", data: { type: "text" } },
      {
        type: "data-selection",
        data: { type: "cursor", source: "One.", textBefore: 1 },
      },
      {
        type: "data-selection",
        data: { type: "emptyBlock", before: null },
      },
      // A read without its source.
      { type: "data-document", data: {} },
      // A data part of the app.
      { type: "data-of-the-app", data: {} },
    ];

    for (const part of wrong) {
      expect(await isValid([part]), JSON.stringify(part)).toBe(false);
    }
  });
});

describe("isDocumentPart", () => {
  it("is true for the read of the editor, and false for each other part", () => {
    expect(
      isDocumentPart({
        type: "data-document",
        data: { source: "One two.", documentHash: "a hash" },
      }),
    ).toBe(true);
    expect(isDocumentPart({ type: "text", text: "One two." })).toBe(false);
    expect(
      isDocumentPart({
        type: "data-selection",
        data: { type: "cursor", source: "One two.", textBefore: "" },
      }),
    ).toBe(false);
  });

  it("throws for a read that is not valid", () => {
    expect(() => isDocumentPart({ type: "data-document", data: {} })).toThrow();
  });
});
