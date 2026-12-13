import { convertToModelMessages, type UIMessage } from "ai";
import { describe, expect } from "vite-plus/test";

import type { DocumentAgentDataTypes } from "../../definitions/index.js";
import { convertMarkdownDataPart } from "./dataPartText.js";

type RequestParts = UIMessage<unknown, DocumentAgentDataTypes>["parts"];

/**
 * The texts that the model gets for a message of the user with these
 * parts: what the AI SDK makes of the message with `convertMarkdownDataPart`, as
 * in a chat route.
 */
async function modelTexts(parts: RequestParts): Promise<string[]> {
  const [request] = await convertToModelMessages<
    UIMessage<unknown, DocumentAgentDataTypes>
  >([{ role: "user", parts }], {
    convertDataPart: convertMarkdownDataPart,
  });
  if (request.role !== "user" || typeof request.content === "string") {
    throw new Error("The messages have no message of the user with parts");
  }
  return request.content.flatMap((part) =>
    part.type === "text" ? [part.text] : [],
  );
}

describe("convertMarkdownDataPart", () => {
  it("gives the model a selected text with the markdown of its blocks, each in quotes", async () => {
    const texts = await modelTexts([
      {
        type: "data-selection",
        data: {
          type: "text",
          text: "Title\nOn",
          source: "# Title\n\nOne two.",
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
        data: { type: "cursor", source: "One two.", textBefore: "One" },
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

  it("gives the model the place of a cursor in an empty block: the markdown of the block before it and of the block after it", async () => {
    const texts = await modelTexts([
      {
        type: "data-selection",
        data: { type: "emptyBlock", before: "# Title", after: "One two." },
      },
    ]);

    expect(texts).toEqual([
      [
        "The cursor of the user is in an empty block of the document. The markdown does not show an empty block. If the request is about a place in the document, it is about the place of this empty block.",
        'The markdown of the block before the empty block: "# Title"',
        'The markdown of the block after the empty block: "One two."',
      ].join("\n"),
    ]);
  });

  it("tells the model that an empty block of the cursor is at the start or at the end of the document", async () => {
    const texts = await modelTexts([
      {
        type: "data-selection",
        data: { type: "emptyBlock", after: "# Title" },
      },
      {
        type: "data-selection",
        data: { type: "emptyBlock", before: "One two." },
      },
    ]);

    expect(texts.map((text) => text.split("\n").slice(1))).toEqual([
      [
        "The empty block is at the start of the document.",
        'The markdown of the block after the empty block: "# Title"',
      ],
      [
        'The markdown of the block before the empty block: "One two."',
        "The empty block is at the end of the document.",
      ],
    ]);
  });

  it("gives the model the read of the editor as a call of `readDocument` with its result: the markdown as it is", async () => {
    const texts = await modelTexts([
      { type: "text", text: "Make it shorter." },
      {
        type: "data-document",
        data: { source: "# Title\n\nOne two.\n", documentHash: "a hash" },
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
        data: { type: "cursor", source: "One two.", textBefore: "" },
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
        data: { source: "# Title\n", documentHash: "a hash" },
      },
    ];

    const [request] = await convertToModelMessages<AppMessage>(
      [{ role: "user", parts }],
      {
        // The form in the doc of `convertMarkdownDataPart`.
        convertDataPart: (part) => {
          switch (part.type) {
            case "data-progress":
              return { type: "text", text: `Progress: ${part.data.percent} %` };
            default:
              return convertMarkdownDataPart(part);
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
