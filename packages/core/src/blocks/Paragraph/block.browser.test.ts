import { describe, expect } from "vite-plus/test";

describe("the HTML parse of a paragraph", () => {
  // The markdown export writes an empty paragraph as `<p></p>`.
  it("reads a `<p>` without content as an empty paragraph", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({ mountType: false });

    expect(
      editor.tryParseHTMLToBlocks("<p>Before</p><p></p><p>After</p>"),
    ).toMatchObject([
      { type: "paragraph", content: [{ text: "Before" }] },
      { type: "paragraph", content: [] },
      { type: "paragraph", content: [{ text: "After" }] },
    ]);
  });

  // A `<p>` that only wraps an image is the image, not a paragraph.
  it("reads a `<p>` with only an image as the image", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({ mountType: false });

    expect(editor.tryParseHTMLToBlocks('<p><img src="x"></p>')).toMatchObject([
      { type: "image", props: { url: "x" } },
    ]);
  });

  it("gives no block for a `<p>` with only white space", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({ mountType: false });

    expect(
      editor.tryParseHTMLToBlocks("<p>Before</p><p> </p><p>After</p>"),
    ).toMatchObject([
      { type: "paragraph", content: [{ text: "Before" }] },
      { type: "paragraph", content: [{ text: "After" }] },
    ]);
  });

  it("reads a `<p>` with only a line break as a paragraph with the line break", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({ mountType: false });

    expect(editor.tryParseHTMLToBlocks("<p><br></p>")).toMatchObject([
      { type: "paragraph", content: [{ type: "text", text: "\n" }] },
    ]);
  });
});
