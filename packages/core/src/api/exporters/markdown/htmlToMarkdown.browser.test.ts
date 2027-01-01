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
    '<p><a href="https://example.com/draft.pdf">_draft_ ~~pending~~</a></p>',
    "<table><thead><tr><th>Header</th></tr></thead><tbody><tr><td>a\\<br>b</td></tr></tbody></table>",
    '<p><a href="https://example.com/my file&gt;v.pdf">link</a></p>',
    '<pre><code data-language="js`extra">code</code></pre>',
  ])("round-trips %s", (html) => {
    expect(markdownToHtml(htmlToMarkdown(html))).toBe(html);
  });

  // BlockNote's own links always have a label, so this test uses HTML.
  it('labels a "www." link without text with its address', () => {
    expect(
      htmlToMarkdown('<p><a href="www.example.com/a_b"></a><br>End</p>'),
    ).toBe("[www\\.example.com/a\\_b](www.example.com/a_b)\\\nEnd\n");
  });

  it.each([
    ["linked path", '<a href="C:\\dir\\">C:\\dir\\</a>', "C:\\dir\\"],
    ["unlinked URL", "https://example.com/a\\", "https://example.com/a\\"],
  ])(
    "keeps a backslash at the end of the %s and the break after it",
    (_, html, text) => {
      const reimport = (content: string) =>
        markdownToHtml(htmlToMarkdown(`<p>${content}</p>`));

      expect(reimport(html)).toBe(`<p>${text}</p>`);
      expect(reimport(`${html}<br>End`)).toBe(`<p>${text}<br>End</p>`);
    },
  );

  it.each(["\n", "\r\n", "\r"])(
    "keeps backslashes before a raw line ending (%j)",
    (lineEnding) => {
      expect(htmlToMarkdown(`<p>a\\\\${lineEnding}# b</p>`)).toBe(
        "a\\\\\\\\<br># b\n",
      );
    },
  );

  it("writes a standalone link whose text is its URL as a bare URL", () => {
    const url = "https://example.com/a";

    expect(htmlToMarkdown(`<a href="${url}">${url}</a>`)).toBe(`${url}\n`);
  });

  it("keeps literal punctuation in a standalone link label", () => {
    const markdown = htmlToMarkdown(
      '<a href="https://example.com/draft.pdf">_draft_</a>',
    );

    expect(markdownToHtml(markdown)).toBe(
      '<p><a href="https://example.com/draft.pdf">_draft_</a></p>',
    );
  });

  // The exporter uses these characters as marks while it works.
  it.each([
    "<p>a\uFDD0b\uFDD1c\uFDD2d\uFDD3https://example.com/e</p>",
    "<p><code>a\uFDD0b\uFDD1c\uFDD2d\uFDD3https://example.com/e</code></p>",
    "<p><strong>a\uFDD4</strong>\uFDD0\uFDD5</p>",
    '<p><a href="https://example.com/\uFDD0\uFDD1\uFDD2\uFDD3">link</a></p>',
    "<pre><code>\uFDD0\uFDD1\uFDD2\uFDD3\uFDD4</code></pre>",
  ])("keeps reserved characters of the document in %j", (html) => {
    const marks = (text: string) => text.match(/[\uFDD0-\uFDD9]/g);

    expect(marks(htmlToMarkdown(html))).toEqual(marks(html));
  });

  // Unescaped, the text would come back as a quote, heading, list or divider.
  it.each([
    ["<p>&gt;10% of orders failed</p>", "\\>10% of orders failed\n"],
    ["<p>2024. Revenue grew</p>", "2024\\. Revenue grew\n"],
    ["<p>2) Revenue grew</p>", "2\\) Revenue grew\n"],
    ["<p># of orders: 12</p>", "\\# of orders: 12\n"],
    ["<p>- 5 items</p>", "\\- 5 items\n"],
    ["<p>+ 5 items</p>", "\\+ 5 items\n"],
    ["<p>---</p>", "\\---\n"],
    ["<p>-- -</p>", "\\-- -\n"],
    [
      "<blockquote><p>2024. Revenue grew</p></blockquote>",
      "> 2024\\. Revenue grew\n",
    ],
    [
      "<ul><li><p>&gt;10% of orders failed</p></li></ul>",
      "* \\>10% of orders failed\n",
    ],
    [
      "<ul><li><p>Item</p><p># of orders: 12</p></li></ul>",
      "* Item\n\n  \\# of orders: 12\n",
    ],
  ])("escapes the block marker at the start of %s", (html, markdown) => {
    expect(htmlToMarkdown(html)).toBe(markdown);
    expect(markdownToHtml(markdown)).toBe(html);
  });

  it.each([
    ["<blockquote><p>Quote</p></blockquote>", "> Quote\n"],
    ["<h2>Heading</h2>", "## Heading\n"],
    ["<ol><li><p>Item</p></li></ol>", "1. Item\n"],
    [
      "<p>Up 10% &gt; 5% in 2024. # - + 1)</p>",
      "Up 10% > 5% in 2024. # - + 1)\n",
    ],
    ["<p>#hashtag</p>", "#hashtag\n"],
    ["<p>-5</p>", "-5\n"],
    ["<p>+5</p>", "+5\n"],
    ["<p>2024.5</p>", "2024.5\n"],
    ["<p>--- x</p>", "--- x\n"],
  ])("leaves %s without block marker escapes", (html, markdown) => {
    expect(htmlToMarkdown(html)).toBe(markdown);
    expect(markdownToHtml(markdown)).toBe(html);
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
