import {
  convertToModelMessages,
  safeValidateUIMessages,
  type UIMessage,
} from "ai";
import { describe, expect } from "vite-plus/test";

import {
  convertDocumentAgentDataPart,
  isDocumentPart,
  type DocumentAgentDataTypes,
  documentAgentDataSchemas,
} from "./requestData.js";

type RequestParts = UIMessage<unknown, DocumentAgentDataTypes>["parts"];

/**
 * The texts that the model gets for a message of the user with these
 * parts: what the AI SDK makes of the message with `convertDocumentAgentDataPart`, as
 * in a chat route.
 */
async function modelTexts(parts: RequestParts): Promise<string[]> {
  const [request] = await convertToModelMessages<
    UIMessage<unknown, DocumentAgentDataTypes>
  >([{ role: "user", parts }], {
    convertDataPart: convertDocumentAgentDataPart,
  });
  if (request.role !== "user" || typeof request.content === "string") {
    throw new Error("The messages have no message of the user with parts");
  }
  return request.content.flatMap((part) =>
    part.type === "text" ? [part.text] : [],
  );
}

/** True if the AI SDK accepts a message of the user with these parts (see `documentAgentDataSchemas`). */
async function isValid(parts: unknown[]): Promise<boolean> {
  const validated = await safeValidateUIMessages({
    messages: [{ id: "m1", role: "user", parts }],
    dataSchemas: documentAgentDataSchemas,
  });
  return validated.success;
}

describe("convertDocumentAgentDataPart", () => {
  it("gives the model a selected text with the markdown of its blocks, each in quotes", async () => {
    const texts = await modelTexts([
      {
        type: "data-selection",
        data: {
          type: "text",
          text: "Title\nOn",
          markdown: "# Title\n\nOne two.",
        },
      },
    ]);

    expect(texts).toEqual([
      [
        "The user selected a text of the document for this request. The request is about this text, unless it says otherwise.",
        'The selected text: "Title\\nOn"',
        'The markdown of its blocks: "# Title\\n\\nOne two."',
      ].join("\n"),
    ]);
  });

  it("gives the model the block of the cursor and its text before the cursor", async () => {
    const texts = await modelTexts([
      {
        type: "data-selection",
        data: { type: "cursor", markdown: "One two.", textBefore: "One" },
      },
    ]);

    expect(texts).toEqual([
      [
        "The cursor of the user is in a block of the document. If the request is about a place in the document, it is about this place.",
        'The markdown of the block: "One two."',
        'The text of the block before the cursor: "One"',
      ].join("\n"),
    ]);
  });

  it("gives the model the read of the editor as a call of `readDocument` with its result: the markdown as it is", async () => {
    const texts = await modelTexts([
      { type: "text", text: "Make it shorter." },
      {
        type: "data-document",
        data: { markdown: "# Title\n\nOne two.\n", documentHash: "a hash" },
      },
    ]);

    expect(texts).toEqual([
      "Make it shorter.",
      "Called the readDocument tool with the following input: {}\nResult of calling the readDocument tool:\n# Title\n\nOne two.\n",
    ]);
  });

  it("gives the model each text at the place of its part", async () => {
    const texts = await modelTexts([
      {
        type: "data-selection",
        data: { type: "cursor", markdown: "One two.", textBefore: "" },
      },
      { type: "text", text: "Make it shorter." },
    ]);

    expect(texts.map((text) => text.split("\n")[0])).toEqual([
      "The cursor of the user is in a block of the document. If the request is about a place in the document, it is about this place.",
      "Make it shorter.",
    ]);
  });

  it("works in the converter of an app with a data part of its own: the app gives it the other parts", async () => {
    type AppMessage = UIMessage<
      unknown,
      DocumentAgentDataTypes & { progress: { percent: number } }
    >;
    const parts: AppMessage["parts"] = [
      { type: "data-progress", data: { percent: 50 } },
      {
        type: "data-document",
        data: { markdown: "# Title\n", documentHash: "a hash" },
      },
    ];

    const [request] = await convertToModelMessages<AppMessage>(
      [{ role: "user", parts }],
      {
        // The form in the doc of `convertDocumentAgentDataPart`.
        convertDataPart: (part) => {
          switch (part.type) {
            case "data-progress":
              return { type: "text", text: `Progress: ${part.data.percent} %` };
            default:
              return convertDocumentAgentDataPart(part);
          }
        },
      },
    );

    expect(request.content).toEqual([
      { type: "text", text: "Progress: 50 %" },
      {
        type: "text",
        text: "Called the readDocument tool with the following input: {}\nResult of calling the readDocument tool:\n# Title\n",
      },
    ]);
  });
});

describe("documentAgentDataSchemas", () => {
  it("accept each data part of a request", async () => {
    expect(
      await isValid([
        {
          type: "data-selection",
          data: { type: "text", text: "One", markdown: "One two." },
        },
        { type: "text", text: "Make it shorter." },
        {
          type: "data-document",
          data: { markdown: "One two.", documentHash: "a hash" },
        },
      ]),
    ).toBe(true);
  });

  it("refuse a data part with wrong data, and a data part with a different name", async () => {
    const wrong = [
      // A selection without its fields, and with a field of a wrong type.
      { type: "data-selection", data: { type: "text" } },
      {
        type: "data-selection",
        data: { type: "cursor", markdown: "One.", textBefore: 1 },
      },
      // A read without its markdown.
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
        data: { markdown: "One two.", documentHash: "a hash" },
      }),
    ).toBe(true);
    expect(isDocumentPart({ type: "text", text: "One two." })).toBe(false);
    expect(
      isDocumentPart({
        type: "data-selection",
        data: { type: "cursor", markdown: "One two.", textBefore: "" },
      }),
    ).toBe(false);
  });

  it("throws for a read that is not valid", () => {
    expect(() => isDocumentPart({ type: "data-document", data: {} })).toThrow();
  });
});
