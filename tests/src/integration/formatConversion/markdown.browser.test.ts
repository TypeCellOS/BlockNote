import { micromark } from "micromark";
import { gfm, gfmHtml } from "micromark-extension-gfm";
import type { BlockNoteEditor } from "@blocknote/core";
import { describe, expect } from "vite-plus/test";

import { partialBlocksToBlocksForTesting } from "../../commands/node/formatConversion.js";
import {
  type testEditorOptions,
  useFileTestEditor,
} from "../support/testEditorOptions.js";
import { testOptionsHost } from "../support/testOptions.js";
import type { CoreExportCase } from "./export/exportTestInstances.js";
import { prepareConversionBlocks } from "./prepareConversionBlocks.js";

const it = useFileTestEditor();

type Blocks = CoreExportCase["content"];

type RoundTripCase = {
  name: string;
  input: Blocks;
  output?: Blocks;
  markdown?: string;
};

const struckItalic = {
  type: "text",
  text: "Struck",
  styles: { italic: true, strike: true },
} as const;
const italic = {
  type: "text",
  text: "Italic",
  styles: { italic: true },
} as const;

const spacedLink = {
  type: "link",
  content: "Link",
  href: "https://example.com/my file.pdf",
} as const;
const spacedImage = {
  type: "image",
  props: { url: "https://example.com/my image.png", name: "Example" },
} as const;
const spacedVideo = {
  type: "video",
  props: { url: "https://example.com/my video.mp4", name: "Example" },
} as const;

const blockEdges: Blocks = [
  { type: "heading", content: "Heading\n" },
  { type: "bulletListItem", content: "\nBullet List Item" },
  { type: "numberedListItem", content: "Numbered List Item\n" },
  { type: "checkListItem", content: "Check List Item\n" },
  { type: "quote", content: "Quote\n" },
];
const listItems: Blocks = [
  {
    type: "bulletListItem",
    content: "Bullet 1\nBullet 2",
    children: [{ type: "bulletListItem", content: "Nested 1\nNested 2" }],
  },
  { type: "numberedListItem", content: "Numbered 1\nNumbered 2" },
  { type: "checkListItem", content: "Check 1\nCheck 2" },
];

function tableText(text: string) {
  return [{ type: "text" as const, text, styles: {} }];
}

describe("Markdown export and reimport", () => {
  it.for<RoundTripCase>([
    {
      name: "separates a style from a letter only where GFM needs it",
      input: [
        {
          type: "paragraph",
          content: [
            "see",
            {
              type: "link",
              href: "https://example.com",
              content: [{ type: "text", text: "Docs", styles: { bold: true } }],
            },
            ", un",
            { type: "text", text: "believ", styles: { bold: true } },
            "able",
          ],
        },
      ],
      markdown: `see<!-- -->**[Docs](https://example.com)**, un**believ**able\n`,
    },
    {
      name: "keeps spaces on both sides of inline code",
      input: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: " Code text ", styles: { code: true } },
          ],
        },
      ],
    },
    {
      name: "keeps adjacent italic runs with different styles",
      input: [
        { type: "paragraph", content: [struckItalic, italic] },
        {
          type: "paragraph",
          content: [
            italic,
            {
              type: "text",
              text: "Underlined",
              styles: { italic: true, underline: true },
            },
          ],
        },
      ],
      markdown: "*~~Struck~~Italic*\n\n*ItalicUnderlined*\n",
      // Markdown drops underline, leaving a single italic run.
      output: [
        { type: "paragraph", content: [struckItalic, italic] },
        {
          type: "paragraph",
          content: [{ ...italic, text: "ItalicUnderlined" }],
        },
      ],
    },
    {
      name: "keeps literal underscores and tildes next to formatted text",
      input: [
        {
          type: "paragraph",
          content: [
            "Check _draft_, order_id, \\_notes_, and ~~pending~~ before ",
            italic,
            " and ~",
            { type: "text", text: "obsolete", styles: { strike: true } },
            "~.",
          ],
        },
        { type: "paragraph", content: "~~~" },
      ],
    },
    {
      name: "keeps text that starts like a quote or a list item",
      input: [
        { type: "paragraph", content: ">10% of orders failed" },
        { type: "paragraph", content: "2024. Revenue grew" },
        { type: "quote", content: "- 5 items" },
      ],
      markdown:
        "\\>10% of orders failed\n\n2024\\. Revenue grew\n\n> \\- 5 items\n",
    },
    {
      name: "keeps an indented first paragraph that starts like a heading",
      input: [{ type: "paragraph", content: "    # report" }],
      output: [{ type: "paragraph", content: "# report" }],
      markdown: "\\# report\n",
    },
    {
      name: "keeps an indented paragraph that starts like a list item",
      input: [
        { type: "paragraph", content: "Intro" },
        { type: "paragraph", content: "\t2024. Revenue grew" },
      ],
      markdown: "Intro\n\n\t2024\\. Revenue grew\n",
    },
    {
      name: "keeps a URL with underscores and tildes as a bare link",
      input: [
        {
          type: "paragraph",
          content: [
            {
              type: "link",
              content: "https://example.com/~user/order_id",
              href: "https://example.com/~user/order_id",
            },
          ],
        },
      ],
      markdown: "https://example.com/~user/order_id\n",
    },
    {
      name: "does not turn a plain URL with escaped punctuation into a broken link",
      input: [
        {
          type: "paragraph",
          content:
            "Use https://example.com/~user/order_id or www.example.com/a_b.",
        },
      ],
    },
    {
      name: "preserves parentheses and non-breaking spaces in link destinations",
      input: [
        {
          type: "paragraph",
          content: [
            {
              type: "link",
              content: "Parentheses",
              href: "https://example.com/wiki/Page_(topic)",
            },
            " and ",
            {
              type: "link",
              content: "Non-breaking space",
              href: "https://example.com/my\u00a0file.pdf",
            },
          ],
        },
      ],
    },
    {
      name: "preserves spaces in link, image, and video destinations",
      input: [
        { type: "paragraph", content: [spacedLink] },
        spacedImage,
        spacedVideo,
      ],
      output: [
        { type: "paragraph", content: [spacedLink] },
        {
          // Images are read via the HTML image's resolved src.
          ...spacedImage,
          props: {
            ...spacedImage.props,
            url: "https://example.com/my%20image.png",
          },
        },
        spacedVideo,
      ],
    },
    {
      name: "keeps backslashes in media destinations",
      input: [
        {
          type: "image",
          props: { url: "\\\\server\\share\\image.png", name: "Example" },
        },
        {
          type: "video",
          props: { url: "C:\\videos\\_old\\video.mp4", name: "Example" },
        },
      ],
    },
    {
      name: "keeps a link with a space in its destination inside its table cell",
      input: [
        {
          type: "table",
          content: {
            type: "tableContent",
            rows: [{ cells: [[spacedLink], "Cell 2"] }],
          },
        },
      ],
    },
    {
      name: "keeps hard breaks inside header and body cells",
      input: [
        {
          type: "table",
          content: {
            type: "tableContent",
            headerRows: 1,
            rows: [
              { cells: [tableText("Header 1\nLine 2"), "Header 2"] },
              { cells: [tableText("Cell 1\nLine 2"), "Cell 2"] },
            ],
          },
        },
      ],
    },
    {
      name: "keeps hard breaks at the edges of cells in a headerless table",
      input: [
        {
          type: "table",
          content: {
            type: "tableContent",
            rows: [{ cells: [tableText("\nCell 1"), tableText("Cell 2\n")] }],
          },
        },
      ],
    },
    {
      name: "preserves hard breaks at the edges of headings, lists and quotes",
      input: [
        ...blockEdges,
        {
          type: "toggleListItem",
          content: "Toggle List Item\n",
          children: [{ type: "paragraph", content: "Child Paragraph\n" }],
        },
      ],
      markdown: [
        "# Heading<br>",
        "",
        "* <br>Bullet List Item",
        "",
        "1. Numbered List Item<br>",
        "",
        "* [ ] Check List Item<br>",
        "",
        "> Quote<br>",
        "",
        "* Toggle List Item<br>",
        "",
        "  Child Paragraph<br>",
        "",
      ].join("\n"),
      // Markdown has no toggle, so it comes back as a bullet list item.
      output: [
        ...blockEdges,
        {
          type: "bulletListItem",
          content: "Toggle List Item\n",
          children: [{ type: "paragraph", content: "Child Paragraph\n" }],
        },
      ],
    },
    {
      name: "keeps the hard break before trailing whitespace",
      input: [{ type: "paragraph", content: "Paragraph\n " }],
      output: [{ type: "paragraph", content: "Paragraph\n" }],
    },
    {
      name: "preserves internal hard breaks in headings",
      input: [{ type: "heading", content: "Line 1\nLine 2" }],
    },
    {
      name: "keeps literal text next to hard breaks and inline delimiters",
      input: [
        { type: "paragraph", content: "A\n B" },
        { type: "quote", content: "A\n B" },
        { type: "heading", content: "A\n ###" },
        {
          type: "paragraph",
          content: [
            "`",
            { type: "text", text: "x", styles: { code: true } },
            "`",
          ],
        },
        {
          type: "paragraph",
          content: [
            { ...struckItalic, text: "a" },
            " ",
            { ...italic, text: "*" },
          ],
        },
      ],
    },
    {
      name: "keeps literal pipes and backslashes inside the same table cell",
      input: [
        {
          type: "table",
          content: {
            type: "tableContent",
            headerRows: 1,
            headerCols: 1,
            rows: [{ cells: [tableText("a\\|b\nc"), "d"] }],
          },
        },
      ],
    },
    {
      name: "preserves internal hard breaks in list items and their children",
      input: [
        ...listItems,
        {
          type: "toggleListItem",
          content: "Toggle",
          children: [{ type: "paragraph", content: "Child 1\nChild 2" }],
        },
      ],
      output: [
        ...listItems,
        {
          type: "bulletListItem",
          content: "Toggle",
          children: [{ type: "paragraph", content: "Child 1\nChild 2" }],
        },
      ],
    },
    {
      name: "preserves the hierarchy of checklists with nested items containing hard breaks",
      input: [
        {
          type: "checkListItem",
          content: "Check A",
          children: [
            {
              type: "bulletListItem",
              content: "Bullet 1\nBullet 2",
              children: [
                { type: "bulletListItem", content: "Nested 1\nNested 2" },
              ],
            },
            { type: "checkListItem", content: "Check 1\nCheck 2" },
          ],
        },
        {
          type: "checkListItem",
          content: "Check B",
          children: [
            { type: "numberedListItem", content: "Numbered 1\nNumbered 2" },
          ],
        },
        {
          type: "checkListItem",
          content: "Check C",
          children: [
            {
              type: "bulletListItem",
              content: "a",
              children: [
                {
                  type: "bulletListItem",
                  content: "b",
                  children: [{ type: "bulletListItem", content: "c\nd" }],
                },
              ],
            },
          ],
        },
      ],
    },
  ])("$name", ({ input, output = input, markdown }, { editor }) => {
    const exported = editor.blocksToMarkdownLossy(
      prepareConversionBlocks(input),
    );
    if (markdown !== undefined) {
      expect(exported).toBe(markdown);
    }

    const expected = partialBlocksToBlocksForTesting(
      editor.schema,
      prepareConversionBlocks(output),
    );
    (testOptionsHost.__TEST_OPTIONS ??= {}).mockID = 0;
    expect(editor.tryParseMarkdownToBlocks(exported)).toStrictEqual(expected);
  });
});

describe("Markdown import", () => {
  it.for<{ name: string; markdown: string; output: Blocks }>([
    {
      name: "keeps wrapped lines in the first paragraph of list items",
      markdown:
        "- a\n  b\nc\n12. **Title**\n    Description\n- [x] Done\\\n  Today",
      output: [
        {
          type: "bulletListItem",
          content: "a\nb\nc",
        },
        {
          type: "numberedListItem",
          props: { start: 12 },
          content: [
            { type: "text", text: "Title\n", styles: { bold: true } },
            "Description",
          ],
        },
        {
          type: "checkListItem",
          props: { checked: true },
          content: "Done\nToday",
        },
      ],
    },
    {
      name: "keeps child paragraphs after a blank line and keeps nested items",
      markdown: "- Parent\n  wrapped\n  - Nested\n    wrapped\n\n  Child",
      output: [
        {
          type: "bulletListItem",
          content: "Parent\nwrapped",
          children: [
            { type: "bulletListItem", content: "Nested\nwrapped" },
            { type: "paragraph", content: "Child" },
          ],
        },
      ],
    },
    {
      name: "strips tabs and spaces at the start of paragraph continuation lines",
      markdown: "aaa\n      bbb\n\tccc",
      output: [{ type: "paragraph", content: "aaa\nbbb\nccc" }],
    },
  ])("$name", ({ markdown, output }, { editor }) => {
    const expected = partialBlocksToBlocksForTesting(
      editor.schema,
      prepareConversionBlocks(output),
    );
    (testOptionsHost.__TEST_OPTIONS ??= {}).mockID = 0;
    expect(editor.tryParseMarkdownToBlocks(markdown)).toStrictEqual(expected);
  });
});

type InlineContent = Exclude<
  NonNullable<Blocks[number]["content"]>,
  string | { type: "tableContent" }
>;
type InlineItem = Exclude<InlineContent[number], string>;
type Styles = {
  bold?: true;
  italic?: true;
  strike?: true;
  underline?: true;
  code?: true;
};
type Editor = Pick<
  BlockNoteEditor<
    (typeof testEditorOptions)["schema"]["blockSchema"],
    (typeof testEditorOptions)["schema"]["inlineContentSchema"],
    (typeof testEditorOptions)["schema"]["styleSchema"]
  >,
  "blocksToHTMLLossy" | "blocksToMarkdownLossy" | "tryParseMarkdownToBlocks"
>;
type ReadText = { text: string; styles: string; href: string };

function styledText(text: string, styles: Styles = {}): InlineItem {
  return { type: "text", text, styles };
}

function link(href: string, text: string, styles: Styles = {}): InlineItem {
  return { type: "link", href, content: [{ type: "text", text, styles }] };
}

function paragraph(content: InlineItem[]): Blocks {
  return [{ type: "paragraph", content }];
}

const styleOfTag: Record<string, string> = {
  STRONG: "bold ",
  EM: "italic ",
  S: "strike ",
  DEL: "strike ",
  CODE: "code ",
};

/** What a reader sees: the text with its styles and links. */
function readHTML(html: string): ReadText[] {
  const { body } = new DOMParser().parseFromString(
    // micromark adds a line ending after a break.
    html.replace(/(<br[^>]*>)\n/g, "$1"),
    "text/html",
  );
  const result: ReadText[] = [];
  const add = (text: string, styles: string, href: string) => {
    const previous = result.at(-1);
    if (previous?.styles === styles && previous.href === href) {
      previous.text += text;
    } else if (text) {
      result.push({ text, styles, href });
    }
  };
  const read = (node: Node, styles: Set<string>, href: string) => {
    if (node instanceof Text) {
      for (const part of node.data.split(/(\s+)/)) {
        // Whether a space is bold cannot be seen, and the export moves spaces.
        const isSpace = part.trim() === "" && !href;
        add(part, isSpace ? "" : [...styles].sort().join(""), href);
      }
    } else if (node instanceof HTMLBRElement) {
      add("\n", "", "");
    } else if (node instanceof Element) {
      const style = styleOfTag[node.tagName];
      // micromark percent-encodes some characters, such as `\`.
      const target = decodeURI(node.getAttribute("href") ?? href);
      for (const child of node.childNodes) {
        read(child, style ? new Set([...styles, style]) : styles, target);
      }
    }
  };
  read(body, new Set(), "");
  // Markdown drops whitespace at the edges of a block.
  const first = result[0];
  const last = result.at(-1);
  if (first && last) {
    first.text = first.text.trimStart();
    last.text = last.text.trimEnd();
  }
  return result.filter(({ text }) => text !== "");
}

/** Documents that BlockNote or a GFM parser reads differently after the export. */
function findMisread(editor: Editor, documents: Blocks[]) {
  return documents.flatMap((blocks) => {
    const markdown = editor.blocksToMarkdownLossy(blocks);
    const expected = readHTML(editor.blocksToHTMLLossy(blocks));
    const imported = readHTML(
      editor.blocksToHTMLLossy(editor.tryParseMarkdownToBlocks(markdown)),
    );
    const asGFM = readHTML(
      micromark(markdown, {
        allowDangerousHtml: true,
        extensions: [gfm()],
        htmlExtensions: [gfmHtml()],
      }),
    );
    const wanted = JSON.stringify(expected);
    return JSON.stringify(imported) === wanted &&
      JSON.stringify(asGFM) === wanted
      ? []
      : [{ markdown, expected, imported, asGFM }];
  });
}

describe("Markdown export of styled text next to other content", () => {
  const neighbors: InlineItem[][] = [
    [],
    [styledText("code", { code: true })],
    ...["a", " a ", "は", "😀", "€", ".", "(", ")", "-", "*", "\nb"].map(
      (text) => [styledText(text)],
    ),
    ...(["bold", "italic", "strike"] as const).flatMap((style) => [
      [styledText("a", { [style]: true })],
      [styledText(".", { [style]: true })],
    ]),
  ];

  it.for<{ name: string; styles: Styles }>([
    { name: "bold", styles: { bold: true } },
    { name: "italic", styles: { italic: true } },
    { name: "struck", styles: { strike: true } },
    { name: "bold and italic", styles: { bold: true, italic: true } },
    { name: "bold and struck", styles: { bold: true, strike: true } },
  ])(
    "is read the same here and by GFM: $name",
    { timeout: 60_000 },
    ({ styles }, { editor }) => {
      const contents = [
        styledText("b", styles),
        styledText("[b]", styles),
        styledText(".", styles),
        styledText("😀", styles),
        link("https://example.com/", "Label", styles),
      ];
      const documents = contents.flatMap((content) =>
        neighbors.flatMap((before) =>
          neighbors.map((after) => paragraph([...before, content, ...after])),
        ),
      );

      expect(findMisread(editor, documents)).toEqual([]);
    },
  );
});
