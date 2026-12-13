import { describe, expect, vi } from "vite-plus/test";

import { markdownToHtml } from "../../parsers/markdown/markdownToHtml.js";
import { htmlToMarkdown } from "./htmlToMarkdown.js";

describe("htmlToMarkdown", () => {
  it.each([
    String.raw`foo\ bar.png`,
    String.raw`\\server\share\my photo.png`,
    "my file).png",
    "my file&gt;v.png",
  ])("round-trips an image pointing to %s", (src) => {
    const image = `<p><img src="${src}" alt="Photo"></p>`;
    expect(markdownToHtml(htmlToMarkdown(image))).toBe(image);
  });

  it("normalizes line endings inside heading code spans without adding a break", () => {
    const markdown = htmlToMarkdown("<h1><code>a\\\nb</code></h1>");

    expect(markdown).toBe("# `a\\ b`\n");
  });

  // A hard break in a heading or a list item is a `<br>` tag. A backslash
  // directly before the tag would escape its `<`.
  it.each(["<h1>a\\<br>b</h1>", "<ul><li><p>a\\<br>b</p></li></ul>"])(
    "keeps a backslash directly before a hard break in %s",
    (html) => {
      expect(markdownToHtml(htmlToMarkdown(html))).toBe(html);
    },
  );

  // The markdown parser reads a line without this indent as a new paragraph
  // after the list. BlockNote blocks give this HTML only for a toggle list
  // item (the paragraph is then in a `details` element), so this test uses
  // HTML.
  it("indents the lines after a hard break in a paragraph of a list item", () => {
    expect(htmlToMarkdown("<ul><li><p>a</p><p>b<br>c</p></li></ul>")).toBe(
      "* a\n\n  b\\\n  c\n",
    );
  });

  it.each([
    "<h1><br>Heading<br></h1>",
    "<h1><br></h1>",
    "<ul><li><p><br>Item<br></p></li></ul>",
    "<ul><li><p><br></p></li></ul>",
    "<blockquote><p><br>Quote<br></p></blockquote>",
    "<p>Above</p><p><br></p><p>Below</p>",
    "<ul><li><p>Item</p><p>First<br># second</p></li></ul>",
    "<ul><li><p>Item</p><p>First<br>* second</p></li></ul>",
    "<p>First<br># second</p>",
    "<table><thead><tr><th>Header</th></tr></thead><tbody><tr><td>a\\<br>b</td></tr></tbody></table>",
    '<p><a href="https://example.com/my file&gt;v.pdf">link</a></p>',
    '<pre><code data-language="js`extra">code</code></pre>',
  ])("round-trips %s", (html) => {
    expect(markdownToHtml(htmlToMarkdown(html))).toBe(html);
  });

  // A custom block can export its text in a `<div>`, as the alert block of
  // the docs does: `<div class="alert"><div>…</div></div>`.
  it.each([
    [
      '<p>First</p><div class="alert"><div>Alert text</div></div><p>Second</p>',
      "First\n\nAlert text\n\nSecond\n",
    ],
    [
      "<div>Some <strong>bold</strong> text, 2 * 3</div><p>Next</p>",
      "Some **bold** text, 2 \\* 3\n\nNext\n",
    ],
    [
      '<div>Area <math display="inline"><semantics><mi>x</mi><annotation encoding="application/x-tex">x</annotation></semantics></math> is big</div><p>Next</p>',
      "Area $x$ is big\n\nNext\n",
    ],
  ])("writes the text of a div as a block of its own: %s", (html, markdown) => {
    expect(htmlToMarkdown(html)).toBe(markdown);
  });

  it("keeps the blocks in a div apart, also below an element that is not a block", () => {
    expect(
      htmlToMarkdown("<div><section><p>First</p><p>Second</p></section></div>"),
    ).toBe("First\n\nSecond\n");
  });

  // In the active document, an element of the HTML can load a resource and
  // run an event handler: each video of an export starts a second request.
  it("keeps the HTML out of the active document", ({ onTestFinished }) => {
    // The code must make no element in the active document: a node that
    // goes into such an element is in the active document from then on.
    const createElement = vi.spyOn(document, "createElement");
    onTestFinished(() => {
      createElement.mockRestore();
    });

    const markdown = htmlToMarkdown(
      `<p>Text</p><video src="video.mp4"></video>`,
    );

    expect(markdown).toBe("Text\n\n![](video.mp4)\n");
    expect(createElement).not.toHaveBeenCalled();
  });
});
