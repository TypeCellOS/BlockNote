import type { BlockNoteEditor, PartialBlock } from "@blocknote/core";
import { computeOperations } from "@blocknote/xl-ai/text-lens";
import { describe, expect } from "vite-plus/test";

import type { SetupEditor } from "../../../../../../tests/src/commands/browser/setupEditor.js";
import { proposalChanges } from "../../../proposal/index.js";
import { proposalWithEntry, testDocument, valid } from "../../../testUtil.js";
import { DocumentAgentSuggestionMarks } from "../suggestionMarks.js";
import { showProposal } from "./showProposal.js";
import { areasOf } from "./suggestions.js";

// The suggestions of the net-difference display as data, in a mounted
// editor. The other tests of the display are in
// `../display.browser.test.ts`.

/** A mounted editor with the document (the test document) and the suggestion marks. */
async function editorWithMarks(
  setupEditor: SetupEditor,
  initialContent: PartialBlock[] = testDocument,
) {
  const { editor } = await setupEditor({
    mountType: "dom",
    initialContent,
    trailingBlock: false,
    extensions: [DocumentAgentSuggestionMarks()],
  });
  return editor;
}

/**
 * Shows the change from the document of the editor to `proposal`, and gives
 * the document of the editor before the display.
 */
function showChangeTo(
  editor: BlockNoteEditor<any, any, any>,
  proposal: PartialBlock[],
) {
  const origin = editor.document;
  showProposal(
    editor,
    valid(computeOperations(editor, { document: proposal })).operations,
  );
  return origin;
}

describe("areasOf", () => {
  it("gives each area the innermost block of each of its suggestions", async ({
    setupEditor,
  }) => {
    const editor = await editorWithMarks(setupEditor, [
      {
        id: "list",
        type: "bulletListItem",
        content: "Item",
        children: [{ id: "child", type: "paragraph", content: "Child" }],
      },
    ]);
    const proposal = proposalWithEntry(
      editor,
      (proposalEditor) =>
        valid(
          computeOperations(proposalEditor, {
            document: [
              {
                ...proposalEditor.document[0],
                children: [
                  {
                    ...proposalEditor.document[0].children[0],
                    content: "Child text",
                  },
                ],
              },
            ],
          }),
        ).operations,
    );
    showProposal(editor, proposalChanges(editor, proposal));

    expect(
      areasOf(editor).map(({ id, suggestions }) => [
        id,
        suggestions.map(({ blockIds }) => blockIds),
      ]),
    ).toEqual([[1, [["child"]]]]);
  });
});

describe("areasOf: the suggestions of an area", () => {
  const words: PartialBlock[] = [
    { id: "p", type: "paragraph", content: "The quick fox jumps." },
    { id: "q", type: "paragraph", content: "To remove." },
    { id: "r", type: "paragraph", content: "A paragraph." },
  ];

  function table(...cells: string[]): PartialBlock {
    return {
      id: "t",
      type: "table",
      content: {
        type: "tableContent",
        rows: [{ cells: cells.slice(0, 2) }, { cells: cells.slice(2) }],
      },
    };
  }

  /** The suggestions of the display, for each area. */
  function suggestionsOf(editor: BlockNoteEditor<any, any, any>) {
    return areasOf(editor).map(({ suggestions }) => suggestions);
  }

  /** The content of each suggestion of the display. */
  function contentsOf(editor: BlockNoteEditor<any, any, any>) {
    return areasOf(editor).flatMap(({ suggestions }) =>
      suggestions.map(({ content }) => content),
    );
  }

  it("gives a suggestion its range in the document and in the proposal document", async ({
    setupEditor,
  }) => {
    const editor = await editorWithMarks(setupEditor, words);

    // "very " is new, and " jumps" is removed.
    showChangeTo(editor, [
      { id: "p", type: "paragraph", content: "The very quick fox." },
      words[1],
      words[2],
    ]);

    // The text of the first block starts at position 3 of the document.
    expect(
      suggestionsOf(editor).map((suggestions) =>
        suggestions.map(({ blockIds, inDocument, inProposal }) => ({
          blockIds,
          inDocument,
          inProposal,
        })),
      ),
    ).toEqual([
      [
        {
          blockIds: ["p"],
          // An inserted text has no size in the document.
          inDocument: { from: 7, to: 7 },
          inProposal: { from: 7, to: 12 },
        },
      ],
      [
        {
          blockIds: ["p"],
          // The document does not have "very ": " jumps" is at 16 there.
          inDocument: { from: 16, to: 22 },
          inProposal: { from: 21, to: 21 },
        },
      ],
    ]);
  });

  it("gives a suggestion on a block the range of the block: a new block has no size in the document, and a removed block none in the proposal document", async ({
    setupEditor,
  }) => {
    const editor = await editorWithMarks(setupEditor, words);

    showChangeTo(editor, [
      words[0],
      { id: "new", type: "paragraph", content: "New." },
      { id: "r", type: "heading", content: "A paragraph." },
    ]);

    /** The size of the first suggestion of a block in the two documents. */
    function sizesOf(blockId: string) {
      const [first] = suggestionsOf(editor)
        .flat()
        .filter((suggestion) => suggestion.blockIds.includes(blockId));
      return {
        inDocument: first.inDocument.to - first.inDocument.from,
        inProposal: first.inProposal.to - first.inProposal.from,
      };
    }
    // A block container, its content node and the text "New.".
    expect(sizesOf("new")).toEqual({ inDocument: 0, inProposal: 8 });
    expect(sizesOf("q")).toEqual({ inDocument: 14, inProposal: 0 });
    // The new type of a block: the range of its content node.
    expect(sizesOf("r")).toEqual({ inDocument: 14, inProposal: 14 });
  });

  it("gives a place of blocks each block in it: a new block with a child block, and a new group of child blocks", async ({
    setupEditor,
  }) => {
    const editor = await editorWithMarks(setupEditor, words);

    // A new block with a child block, and a first child block for `r`.
    showChangeTo(editor, [
      words[0],
      words[1],
      {
        id: "new",
        type: "paragraph",
        content: "New.",
        children: [{ id: "inNew", type: "paragraph", content: "Child." }],
      },
      {
        ...words[2],
        children: [{ id: "inR", type: "paragraph", content: "Child of r." }],
      },
    ]);

    const places = suggestionsOf(editor)
      .flat()
      .filter(({ place }) => place)
      .map(({ blockIds }) => blockIds);
    expect(places).toEqual([["new", "inNew"], ["inR"]]);
    // The text in a new block is not a place.
    expect(
      suggestionsOf(editor)
        .flat()
        .filter(({ place }) => !place)
        .map(({ blockIds }) => blockIds),
    ).toEqual([["new"], ["inNew"], ["inR"]]);
  });

  it("gives two suggestions with the same change in two cells of a table the same content, at two places", async ({
    setupEditor,
  }) => {
    const editor = await editorWithMarks(setupEditor, [
      table("Alpha", "Beta", "Alpha", "Delta"),
    ]);

    // The same new text in two cells.
    showChangeTo(editor, [table("Omega", "Beta", "Omega", "Delta")]);

    const suggestions = suggestionsOf(editor).flat();
    expect(suggestions).toHaveLength(4);
    // A removed text and a new text, each two times.
    expect(new Set(suggestions.map(({ content }) => content)).size).toBe(2);
    for (const side of ["inDocument", "inProposal"] as const) {
      const places = suggestions.map(
        (suggestion) => `${suggestion.content} at ${suggestion[side].from}`,
      );
      expect(new Set(places).size).toBe(4);
    }
  });

  it("gives a new block a content without its ID: a copy of the block has the same content", async ({
    setupEditor,
  }) => {
    const contents = [];
    for (const id of ["new", "copy"]) {
      const editor = await editorWithMarks(setupEditor, words);
      showChangeTo(editor, [
        ...words,
        { id, type: "paragraph", content: "New." },
      ]);
      contents.push(contentsOf(editor));
    }

    // The new block, and its text.
    expect(contents[0]).toHaveLength(2);
    expect(contents[1]).toEqual(contents[0]);
  });

  it("gives a suggestion the same content in two displays, also with a different number of its area", async ({
    setupEditor,
  }) => {
    const heading = (level: number): PartialBlock => ({
      id: "h",
      type: "heading",
      props: { level },
      content: "A heading.",
    });
    const before: PartialBlock = {
      id: "b",
      type: "paragraph",
      content: "Before.",
    };
    /** The content of each suggestion of the heading. */
    function ofHeading(editor: BlockNoteEditor<any, any, any>) {
      return areasOf(editor)
        .flatMap(({ suggestions }) => suggestions)
        .filter(({ blockIds }) => blockIds.includes("h"))
        .map(({ content }) => content);
    }

    const alone = await editorWithMarks(setupEditor, [before, heading(1)]);
    showChangeTo(alone, [before, heading(2)]);
    // A change before the heading: the suggestion of the heading is in the
    // second area, and the library gives it a different ID.
    const second = await editorWithMarks(setupEditor, [before, heading(1)]);
    showChangeTo(second, [{ ...before, content: "Before, more." }, heading(2)]);

    expect(areasOf(second)).toHaveLength(2);
    expect(ofHeading(alone)).toHaveLength(1);
    expect(ofHeading(second)).toEqual(ofHeading(alone));
  });

  it("gives a different content to a different change: the text, a style, or the value of an attribute", async ({
    setupEditor,
  }) => {
    const heading = (level: number): PartialBlock => ({
      id: "h",
      type: "heading",
      props: { level },
      content: "A heading.",
    });
    const changes: PartialBlock[][] = [
      [heading(1), { id: "new", type: "paragraph", content: "New." }],
      [heading(1), { id: "new", type: "paragraph", content: "Other." }],
      [
        heading(1),
        {
          id: "new",
          type: "paragraph",
          content: [{ type: "text", text: "New.", styles: { bold: true } }],
        },
      ],
      [heading(2)],
      [heading(3)],
    ];
    const contents = [];
    for (const change of changes) {
      const editor = await editorWithMarks(setupEditor, [heading(1)]);
      showChangeTo(editor, change);
      contents.push(JSON.stringify(contentsOf(editor)));
    }

    expect(new Set(contents).size).toBe(changes.length);
  });
});
