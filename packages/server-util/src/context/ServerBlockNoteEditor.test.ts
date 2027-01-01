import { Block } from "@blocknote/core";
import { describe, expect, it } from "vite-plus/test";
import { useServerDOM } from "../../testServerDOM.js";
import { ServerBlockNoteEditor } from "./ServerBlockNoteEditor.js";

describe("Test ServerBlockNoteEditor", () => {
  useServerDOM();
  const editor = ServerBlockNoteEditor.create();

  const blocks: Block[] = [
    {
      id: "1",
      type: "heading",
      props: {
        backgroundColor: "blue",
        textColor: "yellow",
        textAlignment: "right",
        level: 2,
        isToggleable: false,
      },
      content: [
        {
          type: "text",
          text: "Heading ",
          styles: {
            bold: true,
            underline: true,
          },
        },
        {
          type: "text",
          text: "2",
          styles: {
            italic: true,
            strike: true,
          },
        },
      ],
      children: [
        {
          id: "2",
          type: "paragraph",
          props: {
            backgroundColor: "red",
            textAlignment: "left",
            textColor: "default",
          },
          content: [
            {
              type: "text",
              text: "Paragraph",
              styles: {},
            },
          ],
          children: [],
        },
        {
          id: "3",
          type: "bulletListItem",
          props: {
            backgroundColor: "default",
            textColor: "default",
            textAlignment: "left",
          },
          content: [
            {
              type: "text",
              text: "list item",
              styles: {},
            },
          ],
          children: [],
        },
      ],
    },
    {
      id: "4",
      type: "image",
      props: {
        backgroundColor: "default",
        textAlignment: "left",
        name: "Example",
        url: "exampleURL",
        caption: "Caption",
        previewWidth: 256,
      },
      content: undefined,
      children: [],
    },
    {
      id: "5",
      type: "image",
      props: {
        backgroundColor: "default",
        textAlignment: "left",
        name: "Example",
        url: "exampleURL",
        caption: "Caption",
        previewWidth: 256,
      },
      content: undefined,
      children: [],
    },
  ];

  it("converts to and from HTML (blocksToHTMLLossy)", async () => {
    const html = await editor.blocksToHTMLLossy(blocks);
    expect(html).toMatchSnapshot();

    const blockOutput = await editor.tryParseHTMLToBlocks(html);
    expect(blockOutput).toMatchSnapshot();
  });

  it("exports expanded toggles without browser storage", async () => {
    const html = await editor.blocksToFullHTML([
      {
        type: "toggleListItem",
        content: "Parent",
        children: [{ type: "paragraph", content: "Child" }],
      },
      { type: "heading", props: { isToggleable: true }, content: "Heading" },
    ]);

    const root = document.createElement("div");
    root.innerHTML = html;
    expect(
      root.querySelectorAll('.bn-toggle-button[aria-expanded="true"]'),
    ).toHaveLength(2);
    expect(root.querySelector(".bn-toggle-add-block-button")).toBeNull();
  });

  it("converts to HTML (blocksToFullHTML)", async () => {
    const html = await editor.blocksToFullHTML(blocks);
    expect(
      html.replace(/bn-export-list-[\da-f-]{36}-/g, "bn-export-list-"),
    ).toMatchSnapshot();
  });

  it("converts to and from markdown (blocksToMarkdownLossy)", async () => {
    const md = await editor.blocksToMarkdownLossy(blocks);
    expect(md).toMatchSnapshot();

    const blockOutput = await editor.tryParseMarkdownToBlocks(md);
    expect(blockOutput).toMatchSnapshot();
  });
});
