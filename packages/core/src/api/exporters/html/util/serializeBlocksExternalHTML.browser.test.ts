import { describe, expect } from "vite-plus/test";

import { BlockNoteSchema } from "../../../../blocks/BlockNoteSchema.js";
import {
  defaultBlockSpecs,
  type PartialBlock,
} from "../../../../blocks/defaultBlocks.js";
import { createBlockSpec } from "../../../../schema/index.js";

// A block that leaves itself out of the external HTML.
function createOmittedBlock<const Type extends string>(type: Type) {
  return createBlockSpec(
    { type, propSchema: {}, content: "none" },
    {
      render: () => ({ dom: document.createElement("div") }),
      toExternalHTML: () => null,
    },
  )();
}

function parseHTML(html: string) {
  const dom = document.createElement("div");
  dom.innerHTML = html;
  return dom;
}

describe("a block that exports as nothing", () => {
  it("keeps the ordered list restart after an omitted image in HTML and Markdown", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({ mountType: false });
    const blocks = [
      { type: "numberedListItem", content: "A" },
      { type: "image" },
      { type: "numberedListItem", content: "B", props: { start: 10 } },
      { type: "numberedListItem", content: "C" },
    ] as const;
    const dom = parseHTML(editor.blocksToHTMLLossy([...blocks]));

    expect(
      Array.from(dom.children, (list) => [
        list.tagName,
        list.getAttribute("start"),
        list.textContent,
      ]),
    ).toEqual([
      ["OL", null, "A"],
      ["OL", "10", "BC"],
    ]);

    const markdown = editor.blocksToMarkdownLossy([...blocks]);
    expect(editor.tryParseMarkdownToBlocks(markdown)).toMatchObject([
      { type: "numberedListItem", content: [{ text: "A" }] },
      {
        type: "numberedListItem",
        props: { start: 10 },
        content: [{ text: "B" }],
      },
      { type: "numberedListItem", content: [{ text: "C" }] },
    ]);
  });

  // The serializer puts a child list of a list item into the item before it.
  // The item before a block that is left out is not the item of that block.
  it("keeps its child list out of the list item before it", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: false,
      schema: BlockNoteSchema.create({
        blockSpecs: {
          ...defaultBlockSpecs,
          omitted: createOmittedBlock("omitted"),
        },
      }),
    });

    const dom = parseHTML(
      editor.blocksToHTMLLossy([
        { type: "bulletListItem", content: "A" },
        {
          type: "omitted",
          children: [{ type: "bulletListItem", content: "B" }],
        },
      ]),
    );

    expect(
      Array.from(dom.querySelectorAll("li"), (item) => item.textContent),
    ).toEqual(["A", "B"]);
    expect(dom.querySelector("li li")).toBeNull();
  });

  // A list item type that is left out made an empty list, and the child list
  // had no item to go into.
  it("is not an item of a list, and its child list follows", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: false,
      schema: BlockNoteSchema.create({
        blockSpecs: {
          ...defaultBlockSpecs,
          bulletListItem: createOmittedBlock("bulletListItem"),
        },
      }),
    });

    const dom = parseHTML(
      editor.blocksToHTMLLossy([
        {
          type: "bulletListItem",
          children: [{ type: "numberedListItem", content: "B" }],
        },
      ]),
    );

    expect(dom.querySelector("ul")).toBeNull();
    expect(
      Array.from(dom.querySelectorAll("ol > li"), (item) => item.textContent),
    ).toEqual(["B"]);
  });
});

describe("numbered list items with nested blocks", () => {
  const lists = (dom: HTMLElement) =>
    Array.from(dom.children, (el) => [
      el.tagName,
      el.getAttribute("start"),
      el.textContent,
    ]);

  it("keeps counting after blocks that are un-nested from an item", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({ mountType: false });
    const blocks: PartialBlock[] = [
      { type: "numberedListItem", content: "A" },
      {
        type: "numberedListItem",
        content: "B",
        children: [{ type: "paragraph", content: "note" }],
      },
      { type: "numberedListItem", content: "C" },
      { type: "numberedListItem", content: "D" },
    ];

    expect(lists(parseHTML(editor.blocksToHTMLLossy(blocks)))).toEqual([
      ["OL", null, "AB"],
      ["P", null, "note"],
      ["OL", "3", "CD"],
    ]);
    expect(editor.blocksToMarkdownLossy(blocks)).toBe(
      "1. A\n2. B\n\nnote\n\n3. C\n4. D\n",
    );
  });

  it("counts on from a custom start number", async ({ setupEditor }) => {
    const { editor } = await setupEditor({ mountType: false });

    expect(
      editor.blocksToMarkdownLossy([
        {
          type: "numberedListItem",
          content: "A",
          props: { start: 5 },
          children: [{ type: "paragraph", content: "note" }],
        },
        { type: "numberedListItem", content: "B" },
      ]),
    ).toBe("5. A\n\nnote\n\n6. B\n");
  });

  it("does not add an item to a list un-nested from the item before it", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({ mountType: false });

    expect(
      lists(
        parseHTML(
          editor.blocksToHTMLLossy([
            {
              type: "numberedListItem",
              content: "A",
              children: [
                { type: "paragraph", content: "note" },
                { type: "numberedListItem", content: "nested" },
              ],
            },
            { type: "numberedListItem", content: "B" },
          ]),
        ),
      ),
    ).toEqual([
      ["OL", null, "A"],
      ["P", null, "note"],
      ["OL", null, "nested"],
      ["OL", "2", "B"],
    ]);
  });

  it("does not add an item to a list un-nested from a paragraph before it", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({ mountType: false });

    expect(
      lists(
        parseHTML(
          editor.blocksToHTMLLossy([
            {
              type: "paragraph",
              content: "intro",
              children: [{ type: "numberedListItem", content: "X" }],
            },
            {
              type: "numberedListItem",
              content: "B",
              children: [{ type: "paragraph", content: "note" }],
            },
            { type: "numberedListItem", content: "C" },
          ]),
        ),
      ),
    ).toEqual([
      ["P", null, "intro"],
      ["OL", null, "X"],
      ["OL", null, "B"],
      ["P", null, "note"],
      ["OL", "2", "C"],
    ]);
  });

  it("starts at 1 again after a block that is not in the list", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({ mountType: false });

    expect(
      lists(
        parseHTML(
          editor.blocksToHTMLLossy([
            { type: "numberedListItem", content: "A" },
            { type: "paragraph", content: "break" },
            { type: "numberedListItem", content: "B" },
          ]),
        ),
      ),
    ).toEqual([
      ["OL", null, "A"],
      ["P", null, "break"],
      ["OL", null, "B"],
    ]);
  });
});
