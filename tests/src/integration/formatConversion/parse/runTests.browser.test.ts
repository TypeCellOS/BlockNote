import { beforeAll, describe, expect } from "vite-plus/test";

import { useFileTestEditor } from "../../support/testEditorOptions.js";
import { testParseHTML, testParseMarkdown } from "./parseTestExecutors.js";
import { htmlParseCases, markdownParseCases } from "./parseTestInstances.js";

// Parsing reads the schema and does not install the result in the editor.
const it = useFileTestEditor();

beforeAll(() => {
  // Keep relative URL fixtures independent of the browser runner's port.
  const base = document.createElement("base");
  base.href = "http://localhost:3000/";
  document.head.prepend(base);
  return () => base.remove();
});

// Tests for verifying that importing blocks from other formats works as
// expected. Used for specific cases for when content from outside the editor is
// imported as blocks. This includes content from other editors, as well as
// content from the web that has produced bugs in the past.
describe("Parse tests (HTML)", () => {
  for (const testCase of htmlParseCases) {
    it(`${testCase.name}`, async ({ editor }) => {
      await testParseHTML(editor, testCase);
    });
  }

  it("returns no blocks for media without a usable source", ({ editor }) => {
    expect(
      editor.tryParseHTMLToBlocks(
        `<img src=" "><img data-url="" src="example.png">
         <audio><source src=""></audio>
         <video><div><source src="not-the-video.mp4"></div></video>`,
      ),
    ).toEqual([]);
  });

  it("keeps surrounding text and captions when it skips source-less media", ({
    editor,
  }) => {
    expect(
      editor.tryParseHTMLToBlocks(`<p>Before</p>
        <img data-name="Image"><video></video><audio></audio><embed>
        <figure><video></video><figcaption>Caption</figcaption></figure>
        <ul><li>List item<img src=""></li></ul>`),
    ).toMatchObject([
      { type: "paragraph", content: [{ text: "Before" }] },
      { type: "paragraph", content: [{ text: "Caption" }] },
      {
        type: "bulletListItem",
        content: [{ text: "List item" }],
        children: [],
      },
    ]);
  });

  it("prefers figure and element URLs, then uses the first usable direct source", ({
    editor,
  }) => {
    expect(
      editor.tryParseHTMLToBlocks(`<figure data-url="figure.png">
          <img data-url="element.png" src="fallback.png"><figcaption>Caption</figcaption>
        </figure>
        <embed data-url="file.pdf" src="fallback.pdf">
        <audio><source src="audio.mp3"></audio>
        <video><source><source src=" "><source src="first.mp4"><source src="second.mp4"></video>`),
    ).toMatchObject([
      { type: "image", props: { url: "figure.png", caption: "Caption" } },
      { type: "file", props: { url: "file.pdf" } },
      { type: "audio", props: { url: "audio.mp3" } },
      { type: "video", props: { url: "first.mp4" } },
    ]);
  });
});

describe("Parse tests (Markdown)", () => {
  for (const testCase of markdownParseCases) {
    it(`${testCase.name}`, async ({ editor }) => {
      await testParseMarkdown(editor, testCase);
    });
  }

  it("skips empty image syntax and imports multiline raw video before a heading", ({
    editor,
  }) => {
    expect(
      editor.tryParseMarkdownToBlocks(`![Image]()

<video controls>
  <source src="video.mp4">
</video>
## Notes`),
    ).toMatchObject([
      { type: "video", props: { url: "video.mp4" } },
      { type: "heading", props: { level: 2 }, content: [{ text: "Notes" }] },
    ]);
  });
});
