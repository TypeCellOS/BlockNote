import type { Block, BlockNoteEditor, PartialBlock } from "@blocknote/core";
import { computeOperations } from "@blocknote/xl-ai/text-lens";
import { TextSelection } from "prosemirror-state";
import { describe, expect } from "vite-plus/test";

import type { SetupEditor } from "../../../../../tests/src/commands/browser/setupEditor.js";
import { createProposalEditor, proposalChanges } from "../../proposal/index.js";
import {
  operationsForTexts,
  proposalWithEntry,
  rowsOf,
  selectText,
  suggestionsOf,
  tableOf,
  testDocument,
  textsOf,
  valid,
} from "../../testUtil.js";
import { areasOf, showProposal } from "../../testUtilDisplay.js";
import {
  clearProposal,
  documentWithAcceptedArea,
  mainDocumentOf,
  proposalWithRejectedArea,
  selectionOfDisplay,
} from "./display.js";
import { DocumentAgentSuggestionMarks } from "./suggestionMarks.js";

// The display of a proposal in a mounted editor. The rules of the areas
// have their tests in `areas.test.ts`.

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

/** A document with a centered red paragraph, for the change of the type of a block. */
const formattedDocument: PartialBlock[] = [
  { id: "title", type: "heading", content: "Title" },
  { id: "p1", type: "paragraph", content: "One." },
  {
    id: "p2",
    type: "paragraph",
    props: { textAlignment: "center", textColor: "red" },
    content: "Two.",
  },
  { id: "p3", type: "paragraph", content: "Three." },
  { id: "p4", type: "paragraph", content: "Four words here, and more words." },
  { id: "p5", type: "paragraph", content: "Five." },
];

/**
 * A proposal for `formattedDocument` with each kind of change, in five
 * areas: (1) a new level of the title, (2) the centered red paragraph
 * becomes a centered red heading, (3) and (4) two text changes in one
 * paragraph, (5) a block that the proposal removes, with a new block in its
 * place.
 */
function changeOfEachKind(editor: BlockNoteEditor<any, any, any>) {
  const proposal = proposalWithEntry(editor, (proposalEditor) => {
    const [title, p1, p2, p3, p4] = proposalEditor.document;
    return valid(
      computeOperations(proposalEditor, {
        document: [
          { ...title, props: { ...title.props, level: 2 } },
          p1,
          { ...p2, type: "heading", props: { ...p2.props, level: 3 } },
          p3,
          { ...p4, content: "Four new words here, and other words." },
          { id: "new", type: "paragraph", content: "Inserted." },
        ] as PartialBlock[],
      }),
    ).operations;
  });
  const target = createProposalEditor(editor.schema, proposal).document;
  return { proposal, target, operations: proposalChanges(editor, proposal) };
}

/** The type, the props that are not default, and the text of each block. */
function summaryOf(blocks: Block<any, any, any>[]): string[] {
  return blocks.map((block, index) => {
    const props = Object.entries(block.props as Record<string, unknown>)
      .filter(
        ([, value]) => !["default", "left", false].includes(value as string),
      )
      .map(([name, value]) => `${name}=${String(value)}`);
    return `${block.type}(${props.join(" ")}) ${textsOf(blocks)[index]}`;
  });
}

/** The changes of a proposal that changes the title and the second paragraph. */
function titleAndLastParagraph(editor: BlockNoteEditor<any, any, any>) {
  const proposal = proposalWithEntry(editor, (proposalEditor) =>
    operationsForTexts(proposalEditor, ["A", "First paragraph.", "C"]),
  );
  return { proposal, operations: proposalChanges(editor, proposal) };
}

describe("showProposal", () => {
  it("shows each area as suggestions, with the number of the area as their ID", async ({
    setupEditor,
  }) => {
    const editor = await editorWithMarks(setupEditor);
    const { operations } = titleAndLastParagraph(editor);

    showProposal(editor, operations);

    expect(suggestionsOf(editor.prosemirrorState.doc)).toEqual([
      "deletion 1: Title",
      "insertion 1: A",
      "deletion 2: Second paragraph.",
      "insertion 2: C",
    ]);
  });

  it("is not a change of the document: no change event, and no step of the undo history", async ({
    setupEditor,
  }) => {
    const editor = await editorWithMarks(setupEditor);
    const { operations } = titleAndLastParagraph(editor);
    let changes = 0;
    editor.onChange(() => {
      changes += 1;
    });

    showProposal(editor, operations);
    editor.undo();

    expect(changes).toBe(0);
    expect(suggestionsOf(editor.prosemirrorState.doc)).toHaveLength(4);
  });

  it("shows a move as two areas: an insertion at the new place and a removal at the old place", async ({
    setupEditor,
  }) => {
    const editor = await editorWithMarks(setupEditor);
    const proposal = proposalWithEntry(editor, (proposalEditor) => {
      const [title, first, second] = proposalEditor.document;
      return valid(
        computeOperations(proposalEditor, {
          document: [second, title, first],
        }),
      ).operations;
    });

    showProposal(editor, proposalChanges(editor, proposal));

    expect(suggestionsOf(editor.prosemirrorState.doc)).toEqual([
      "block insertion 1: Second paragraph.",
      "insertion 1: Second paragraph.",
      "block deletion 2: Second paragraph.",
    ]);
  });

  it("shows the removal of all child blocks of a block as one removal of their group", async ({
    setupEditor,
  }) => {
    const editor = await editorWithMarks(setupEditor, [
      {
        id: "parent",
        type: "paragraph",
        content: "Parent.",
        children: [
          { id: "c1", type: "paragraph", content: "One." },
          { id: "c2", type: "paragraph", content: "Two." },
        ],
      },
    ]);
    const origin = editor.document;
    const proposal = proposalWithEntry(editor, (proposalEditor) => {
      const [parent] = proposalEditor.document;
      return valid(
        computeOperations(proposalEditor, {
          document: [{ ...parent, children: [] }],
        }),
      ).operations;
    });

    showProposal(editor, proposalChanges(editor, proposal));

    // One mark on the group of the child blocks, not one more on a child.
    expect(suggestionsOf(editor.prosemirrorState.doc)).toEqual([
      "block deletion 1: One.Two.",
    ]);
    expect(mainDocumentOf(editor)).toEqual(origin);
  });

  it("shows a block whose type changes with the attributes of the proposal", async ({
    setupEditor,
  }) => {
    const editor = await editorWithMarks(setupEditor, formattedDocument);

    showProposal(editor, changeOfEachKind(editor).operations);

    // The library gives such a block the default attributes of its type.
    expect(summaryOf(editor.document)[2]).toBe(
      "heading(textColor=red textAlignment=center level=3) Two.",
    );
  });

  it("throws for an editor without the suggestion marks", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: "dom",
      initialContent: testDocument,
      trailingBlock: false,
    });
    const { operations } = titleAndLastParagraph(editor);

    expect(() => showProposal(editor, operations)).toThrow(
      'The schema of the editor has no mark "insertion"',
    );
  });

  it("throws if the editor shows a proposal already", async ({
    setupEditor,
  }) => {
    const editor = await editorWithMarks(setupEditor);
    const { operations } = titleAndLastParagraph(editor);
    showProposal(editor, operations);

    expect(() => showProposal(editor, operations)).toThrow(
      "The document of the editor has suggestion marks",
    );
  });
});

describe("mainDocumentOf", () => {
  it("gives the document without the display while the editor shows a proposal", async ({
    setupEditor,
  }) => {
    const editor = await editorWithMarks(setupEditor);
    const { proposal, operations } = titleAndLastParagraph(editor);
    showProposal(editor, operations);

    // The document of the editor has the inserted and the removed text.
    expect(textsOf(editor.document)).toEqual([
      "TitleA",
      "First paragraph.",
      "Second paragraph.C",
    ]);
    expect(mainDocumentOf(editor)).toEqual(proposal.origin);
  });

  it("gives each block its document form, also a block whose type changed", async ({
    setupEditor,
  }) => {
    const editor = await editorWithMarks(setupEditor, formattedDocument);
    const origin = editor.document;

    showProposal(editor, changeOfEachKind(editor).operations);

    expect(mainDocumentOf(editor)).toEqual(origin);
  });
});

describe("documentWithAcceptedArea and proposalWithRejectedArea", () => {
  it("gives the document after an accept of one area: that area applied, and the open areas as in the document", async ({
    setupEditor,
  }) => {
    const editor = await editorWithMarks(setupEditor, formattedDocument);
    const origin = summaryOf(editor.document);
    showProposal(editor, changeOfEachKind(editor).operations);

    /** The blocks of the document after an accept of the area that differ from the origin. */
    function onlyArea(area: number) {
      const summary = summaryOf(
        documentWithAcceptedArea(editor, area).document,
      );
      return summary.filter((block) => !origin.includes(block));
    }

    expect([1, 2, 3, 4, 5].map(onlyArea)).toEqual([
      ["heading(level=2) Title"],
      ["heading(textColor=red textAlignment=center level=3) Two."],
      ["paragraph() Four new words here, and more words."],
      ["paragraph() Four words here, and other words."],
      ["paragraph() Inserted."],
    ]);
    // The fifth area also removes the last block.
    expect(documentWithAcceptedArea(editor, 5).document).toHaveLength(6);
  });

  it("gives the proposal document after a reject of one area: that area as in the document, and the open areas as in the proposal", async ({
    setupEditor,
  }) => {
    const editor = await editorWithMarks(setupEditor, formattedDocument);
    const origin = summaryOf(editor.document);
    const { target } = changeOfEachKind(editor);
    showProposal(editor, changeOfEachKind(editor).operations);

    const rejected = summaryOf(proposalWithRejectedArea(editor, 1).proposal);

    // Only the title has the form of the document.
    expect(
      rejected.filter((block) => !summaryOf(target).includes(block)),
    ).toEqual([origin[0]]);
  });
});

/** The test document with a child block in the second paragraph. */
const documentWithChild: PartialBlock[] = [
  { id: "title", type: "heading", content: "Title" },
  { id: "p1", type: "paragraph", content: "First paragraph." },
  {
    id: "p2",
    type: "paragraph",
    content: "Second paragraph.",
    children: [{ id: "child", type: "paragraph", content: "A child." }],
  },
];

/**
 * An editor that shows a move of the second paragraph, with its child
 * block, to the start: area 1 is the new place, area 2 the old place.
 */
async function editorWithMove(setupEditor: SetupEditor) {
  const editor = await editorWithMarks(setupEditor, documentWithChild);
  const proposal = proposalWithEntry(editor, (proposalEditor) => {
    const [title, first, second] = proposalEditor.document;
    return valid(
      computeOperations(proposalEditor, { document: [second, title, first] }),
    ).operations;
  });
  showProposal(editor, proposalChanges(editor, proposal));
  return editor;
}

/** A paragraph with the ID and its upper case as its text. */
function paragraph(id: string, children: PartialBlock[] = []): PartialBlock {
  return { id, type: "paragraph", content: id.toUpperCase(), children };
}

/**
 * An editor with `blocks` that shows a proposal with the blocks that `move`
 * gives for the top-level blocks of the proposal document.
 */
async function editorWithMoveOf(
  setupEditor: SetupEditor,
  blocks: PartialBlock[],
  move: (...blocks: Block<any, any, any>[]) => Block<any, any, any>[],
) {
  const editor = await editorWithMarks(setupEditor, blocks);
  const proposal = proposalWithEntry(
    editor,
    (proposalEditor) =>
      valid(
        computeOperations(proposalEditor, {
          document: move(...proposalEditor.document),
        }),
      ).operations,
  );
  showProposal(editor, proposalChanges(editor, proposal));
  return editor;
}

/** The text of each block and each child block, in the sequence of the document. */
function textsOfTree(blocks: readonly Block<any, any, any>[]): string[] {
  return blocks.flatMap((block) => [
    textsOf([block])[0],
    ...textsOfTree(block.children),
  ]);
}

/** Fails if an ID is in the blocks more than one time. */
function expectUniqueIds(blocks: readonly Block<any, any, any>[]) {
  const ids = idsAndTexts(blocks).map((line) => line.trim().split(":")[0]);
  expect(new Set(ids).size).toBe(ids.length);
}

/** The ID of each block and each child block, and the text of the block. */
function idsAndTexts(blocks: readonly Block<any, any, any>[]): string[] {
  return blocks.flatMap((block) => [
    `${block.id}: ${textsOf([block])[0]}`,
    ...idsAndTexts(block.children).map((child) => `  ${child}`),
  ]);
}

describe("documentWithAcceptedArea, proposalWithRejectedArea and the spaces of a text", () => {
  /** An editor that shows a change of the text of its one paragraph to `text`. */
  async function editorWithTextChange(
    setupEditor: SetupEditor,
    from: string,
    text: string,
  ) {
    const editor = await editorWithMarks(setupEditor, [
      { id: "p", type: "paragraph", content: from },
    ]);
    const proposal = proposalWithEntry(editor, (proposalEditor) =>
      operationsForTexts(proposalEditor, [text]),
    );
    showProposal(editor, proposalChanges(editor, proposal));
    return editor;
  }

  it("gives exactly the proposal after an accept of a removal between two spaces", async ({
    setupEditor,
  }) => {
    const editor = await editorWithTextChange(
      setupEditor,
      "One two three.",
      "One  three.",
    );

    const { document } = documentWithAcceptedArea(editor, 1);

    expect(textsOf(document)).toEqual(["One  three."]);
  });

  it("keeps both spaces after a reject of an insertion between two spaces", async ({
    setupEditor,
  }) => {
    const editor = await editorWithTextChange(
      setupEditor,
      "One  three.",
      "One two three.",
    );

    const { proposal } = proposalWithRejectedArea(editor, 1);

    expect(textsOf(proposal)).toEqual(["One  three."]);
  });
});

describe("documentWithAcceptedArea and proposalWithRejectedArea with a moved block", () => {
  it("gives a moved block a copy with new IDs, with its child blocks, at the old place after an accept of the new place", async ({
    setupEditor,
  }) => {
    const editor = await editorWithMove(setupEditor);

    const { document, copies } = documentWithAcceptedArea(editor, 1);

    const [copy, copyOfChild] = [...copies.keys()];
    expect(idsAndTexts(document)).toEqual([
      "p2: Second paragraph.",
      "  child: A child.",
      "title: Title",
      "p1: First paragraph.",
      `${copy}: Second paragraph.`,
      `  ${copyOfChild}: A child.`,
    ]);
    expect(copies).toEqual(
      new Map([
        [copy, "p2"],
        [copyOfChild, "child"],
      ]),
    );
  });

  it("gives a moved block a copy with new IDs at the new place after a reject of the old place", async ({
    setupEditor,
  }) => {
    const editor = await editorWithMove(setupEditor);

    const { proposal, copies } = proposalWithRejectedArea(editor, 2);

    const [copy, copyOfChild] = [...copies.keys()];
    expect(idsAndTexts(proposal)).toEqual([
      `${copy}: Second paragraph.`,
      `  ${copyOfChild}: A child.`,
      "title: Title",
      "p1: First paragraph.",
      "p2: Second paragraph.",
      "  child: A child.",
    ]);
  });

  it("makes no copy for a decision that keeps a moved block at one place or at no place", async ({
    setupEditor,
  }) => {
    const editor = await editorWithMove(setupEditor);

    const acceptOld = documentWithAcceptedArea(editor, 2);
    const rejectNew = proposalWithRejectedArea(editor, 1);

    // An accept of the old place removes the block; the new place stays open.
    expect(idsAndTexts(acceptOld.document)).toEqual([
      "title: Title",
      "p1: First paragraph.",
    ]);
    // A reject of the new place keeps the removal at the old place in the proposal.
    expect(idsAndTexts(rejectNew.proposal)).toEqual([
      "title: Title",
      "p1: First paragraph.",
    ]);
    expect([acceptOld.copies, rejectNew.copies]).toEqual([
      new Map(),
      new Map(),
    ]);
  });

  it("gives new IDs to each block in the copy, also to a child block of a child block", async ({
    setupEditor,
  }) => {
    // "b" moves to the end: "a", "x" and "y" stay. Area 1 is the old place
    // of "b", area 2 its new place.
    const editor = await editorWithMoveOf(
      setupEditor,
      [
        paragraph("a"),
        paragraph("b", [paragraph("c", [paragraph("d")])]),
        paragraph("x"),
        paragraph("y"),
      ],
      (a, b, x, y) => [a, x, y, b],
    );

    const { document, copies } = documentWithAcceptedArea(editor, 2);

    expect(textsOfTree(document)).toEqual([
      "A",
      "B",
      "C",
      "D",
      "X",
      "Y",
      "B",
      "C",
      "D",
    ]);
    expect(document.at(-1)?.id).toBe("b");
    expect(new Set(copies.values())).toEqual(new Set(["b", "c", "d"]));
    expectUniqueIds(document);
  });

  it("gives a moved child block a copy at its other place, after an accept and after a reject of one place", async ({
    setupEditor,
  }) => {
    // The child block "x" moves out of its parent to the end.
    const editor = await editorWithMoveOf(
      setupEditor,
      [paragraph("p", [paragraph("x"), paragraph("y")]), paragraph("q")],
      (p, q) => [{ ...p, children: [p.children[1]] }, q, p.children[0]],
    );
    // Area 1 is the old place of "x" (in its parent), area 2 its new place.

    const accepted = documentWithAcceptedArea(editor, 2);
    const rejected = proposalWithRejectedArea(editor, 1);

    expect(textsOfTree(accepted.document)).toEqual(["P", "X", "Y", "Q", "X"]);
    expect(accepted.document.at(-1)?.id).toBe("x");
    expect([...accepted.copies.values()]).toEqual(["x"]);
    expect(textsOfTree(rejected.proposal)).toEqual(["P", "X", "Y", "Q", "X"]);
    expect(rejected.proposal[0].children[0].id).toBe("x");
    expect([...rejected.copies.values()]).toEqual(["x"]);
    expectUniqueIds(accepted.document);
    expectUniqueIds(rejected.proposal);
  });

  it("changes nothing of a second move with a decision on one place of the first move", async ({
    setupEditor,
  }) => {
    // "a" moves after "b", and "e" moves after "f": four areas.
    const editor = await editorWithMoveOf(
      setupEditor,
      ["a", "b", "c", "d", "e", "f"].map((id) => paragraph(id)),
      (a, b, c, d, e, f) => [b, a, c, d, f, e],
    );
    expect(areasOf(editor)).toHaveLength(4);

    const accepted = documentWithAcceptedArea(editor, 2);
    const rejected = proposalWithRejectedArea(editor, 1);

    // The second move keeps its form in each document: "e" before "f" in
    // the document, "e" after "f" in the proposal, with its own ID.
    expect(accepted.document.map(({ id }) => id).slice(-3)).toEqual([
      "d",
      "e",
      "f",
    ]);
    expect(rejected.proposal.map(({ id }) => id).slice(-3)).toEqual([
      "d",
      "f",
      "e",
    ]);
    expect([...accepted.copies.values(), ...rejected.copies.values()]).toEqual([
      "a",
      "a",
    ]);
    expectUniqueIds(accepted.document);
    expectUniqueIds(rejected.proposal);
  });

  it("makes no copy if both places of a move are in one area", async ({
    setupEditor,
  }) => {
    // The child block "x" moves to the place right after its parent: only
    // the ends and the starts of blocks are between the two places.
    const editor = await editorWithMoveOf(
      setupEditor,
      [paragraph("p", [paragraph("x")]), paragraph("q")],
      (p, q) => [{ ...p, children: [] }, p.children[0], q],
    );
    expect(areasOf(editor)).toHaveLength(1);

    const accepted = documentWithAcceptedArea(editor, 1);
    const rejected = proposalWithRejectedArea(editor, 1);

    expect(accepted.document.map(({ id }) => id)).toEqual(["p", "x", "q"]);
    expect(rejected.proposal.map(({ id }) => id)).toEqual(["p", "q"]);
    expect(rejected.proposal[0].children.map(({ id }) => id)).toEqual(["x"]);
    expect([accepted.copies, rejected.copies]).toEqual([new Map(), new Map()]);
  });

  it("makes no copy of a block that the proposal only inserts or only removes", async ({
    setupEditor,
  }) => {
    const editor = await editorWithMarks(setupEditor, formattedDocument);
    showProposal(editor, changeOfEachKind(editor).operations);

    // Area 5 inserts one block and removes another block.
    for (const area of [1, 2, 3, 4, 5]) {
      for (const decide of [
        documentWithAcceptedArea,
        proposalWithRejectedArea,
      ]) {
        expect(decide(editor, area).copies).toEqual(new Map());
      }
    }
  });
});

/** A paragraph with the ID and the text. */
function textBlock(id: string, text: string): PartialBlock {
  return { id, type: "paragraph", content: text };
}

const one = textBlock("p1", "one two");
const two = textBlock("p2", "three four");
const middle = textBlock("m1", "Middle one.");
const middleTwo = textBlock("m2", "Middle two.");

/**
 * Changes at the two sides of a boundary between blocks, with only that
 * boundary between them: the document, and the document of the proposal.
 */
const boundaryCases: [string, PartialBlock[], PartialBlock[]][] = [
  [
    "new text at each side",
    [one, two],
    [textBlock("p1", "one twox"), textBlock("p2", "xthree four")],
  ],
  [
    "a removal at each side",
    [one, two],
    [textBlock("p1", "one tw"), textBlock("p2", "hree four")],
  ],
  [
    "new text, then a removal",
    [one, two],
    [textBlock("p1", "one twox"), textBlock("p2", "hree four")],
  ],
  [
    "a removal, then new text",
    [one, two],
    [textBlock("p1", "one tw"), textBlock("p2", "xthree four")],
  ],
  [
    "new text, then a new block",
    [one, two],
    [textBlock("p1", "one twox"), middle, two],
  ],
  [
    "a new block, then new text",
    [one, two],
    [one, middle, textBlock("p2", "xthree four")],
  ],
  [
    "a removal, then a removed block",
    [one, middle, two],
    [textBlock("p1", "one tw"), two],
  ],
  [
    "a removed block, then a removal",
    [one, middle, two],
    [one, textBlock("p2", "hree four")],
  ],
  ["two new blocks", [one, two], [one, middle, middleTwo, two]],
  ["two removed blocks", [one, middle, middleTwo, two], [one, two]],
];

describe("changes at the two sides of a block boundary", () => {
  for (const [name, from, to] of boundaryCases) {
    it(`keeps each block for ${name}: one area, and each decision and the clear give the right document`, async ({
      setupEditor,
    }) => {
      const editor = await editorWithMarks(setupEditor, from);
      const origin = editor.document;
      const proposal = proposalWithEntry(
        editor,
        (proposalEditor) =>
          valid(computeOperations(proposalEditor, { document: to })).operations,
      );
      const target = createProposalEditor(editor.schema, proposal).document;

      showProposal(editor, proposalChanges(editor, proposal));

      expect(areasOf(editor)).toHaveLength(1);
      expect(mainDocumentOf(editor)).toEqual(origin);
      expect(documentWithAcceptedArea(editor, 1).document).toEqual(target);
      expect(proposalWithRejectedArea(editor, 1).proposal).toEqual(origin);
      clearProposal(editor);
      expect(editor.document).toEqual(origin);
    });
  }
});

/** A paragraph "One two three four." with the style on "two three". */
function styledParagraph(style: "italic" | "bold"): PartialBlock {
  return {
    id: "p",
    type: "paragraph",
    content: [
      { type: "text", text: "One ", styles: {} },
      { type: "text", text: "two three", styles: { [style]: true } },
      { type: "text", text: " four.", styles: {} },
    ],
  };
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

describe("two changes of one display on the same content", () => {
  it("shows a change of style as one removal and one insertion of the text", async ({
    setupEditor,
  }) => {
    const editor = await editorWithMarks(setupEditor, [
      styledParagraph("italic"),
    ]);

    const origin = showChangeTo(editor, [styledParagraph("bold")]);

    expect(suggestionsOf(editor.prosemirrorState.doc)).toEqual([
      "deletion 1: two three",
      "insertion 1: two three",
    ]);
    expect(mainDocumentOf(editor)).toEqual(origin);
    expect(documentWithAcceptedArea(editor, 1).document[0].content).toEqual(
      styledParagraph("bold").content,
    );
    clearProposal(editor);
    expect(editor.document).toEqual(origin);
  });

  it("shows a change of a word and a new style of its sentence in one area", async ({
    setupEditor,
  }) => {
    const editor = await editorWithMarks(setupEditor, [
      { id: "p", type: "paragraph", content: "One two three four." },
    ]);
    const proposed: PartialBlock = {
      id: "p",
      type: "paragraph",
      content: [
        { type: "text", text: "One 2 three four.", styles: { bold: true } },
      ],
    };

    const origin = showChangeTo(editor, [proposed]);

    expect(areasOf(editor)).toHaveLength(1);
    expect(mainDocumentOf(editor)).toEqual(origin);
    expect(documentWithAcceptedArea(editor, 1).document[0].content).toEqual(
      proposed.content,
    );
  });

  it("shows a block with a new text at a new place: the old place has the block as it was", async ({
    setupEditor,
  }) => {
    const editor = await editorWithMarks(setupEditor);
    const [title, first] = testDocument;

    const origin = showChangeTo(editor, [
      { id: "p2", type: "paragraph", content: "Second text." },
      title,
      first,
    ]);

    // An inserted block has a mark on the block and on its text. In the
    // removed block, the word that the change of the text removed has its
    // own mark.
    expect(suggestionsOf(editor.prosemirrorState.doc)).toEqual([
      "block insertion 1: Second text.",
      "insertion 1: Second text.",
      "block deletion 2: Second paragraph.",
      "deletion 2: paragraph",
    ]);
    expect(mainDocumentOf(editor)).toEqual(origin);
    expect(textsOf(documentWithAcceptedArea(editor, 1).document)).toEqual([
      "Second text.",
      "Title",
      "First paragraph.",
      "Second paragraph.",
    ]);
    clearProposal(editor);
    expect(editor.document).toEqual(origin);
  });

  it("shows a block with a new type and a new text as a change of the block and a change of its text", async ({
    setupEditor,
  }) => {
    const editor = await editorWithMarks(setupEditor);
    const [title, , second] = testDocument;

    const origin = showChangeTo(editor, [
      title,
      {
        id: "p1",
        type: "heading",
        props: { level: 2 },
        content: "First part.",
      },
      second,
    ]);

    expect(mainDocumentOf(editor)).toEqual(origin);
    const accepted = documentWithAcceptedArea(editor, 1).document[1];
    expect([accepted.type, textsOf([accepted])]).toEqual([
      "heading",
      ["First part."],
    ]);
  });
});

describe("a table in the display", () => {
  /** An editor that shows the change from a table with `from` to a table with `to`. */
  async function editorWithTableChange(
    setupEditor: SetupEditor,
    from: string[][],
    to: string[][],
  ) {
    const editor = await editorWithMarks(setupEditor, [tableOf(from)]);
    const origin = editor.document;
    const proposal = proposalWithEntry(
      editor,
      (proposalEditor) =>
        valid(computeOperations(proposalEditor, { document: [tableOf(to)] }))
          .operations,
    );
    const target = createProposalEditor(editor.schema, proposal).document;
    showProposal(editor, proposalChanges(editor, proposal));
    return { editor, origin, target };
  }

  it("keeps the cells of the removed rows for a new column: the clear and each decision give the right document", async ({
    setupEditor,
  }) => {
    const { editor, origin, target } = await editorWithTableChange(
      setupEditor,
      [
        ["Name", "Age"],
        ["Ann", "30"],
      ],
      [
        ["Name", "Age", "Role"],
        ["Ann", "30", "Designer"],
      ],
    );

    // The table plugin of the editor does not add an empty cell to the
    // removed rows, which have one cell less than the new rows.
    expect(mainDocumentOf(editor)).toEqual(origin);
    expect(documentWithAcceptedArea(editor, 1).document).toEqual(target);
    expect(proposalWithRejectedArea(editor, 1).proposal).toEqual(origin);
    clearProposal(editor);
    expect(editor.document).toEqual(origin);
  });

  it("keeps a short row of the document: the clear gives the document", async ({
    setupEditor,
  }) => {
    // The second row has one cell less than the first row.
    const { editor, origin } = await editorWithTableChange(
      setupEditor,
      [["Name", "Age"], ["Ann"]],
      [["Name", "Years"], ["Ann"]],
    );
    expect(rowsOf(origin)).toEqual([["Name", "Age"], ["Ann"]]);

    clearProposal(editor);

    expect(editor.document).toEqual(origin);
  });
});

describe("selectionOfDisplay", () => {
  const list: PartialBlock[] = [
    {
      id: "item",
      type: "bulletListItem",
      content: "Item text",
      children: [{ id: "child", type: "paragraph", content: "Child" }],
    },
  ];

  it("gives the selected text with the block that it is in", async ({
    setupEditor,
  }) => {
    const editor = await editorWithMarks(setupEditor);
    selectText(editor, "First");

    expect(selectionOfDisplay(editor)).toEqual({
      type: "text",
      text: "First",
      blocks: [expect.objectContaining({ id: "p1" })],
    });
  });

  it("gives each block of a selection over more than one block", async ({
    setupEditor,
  }) => {
    const editor = await editorWithMarks(setupEditor);
    // From the start of "First paragraph." to the end of "Second".
    let from = 0;
    let to = 0;
    editor.prosemirrorState.doc.descendants((node, pos) => {
      if (node.text === "First paragraph.") {
        from = pos;
      }
      if (node.text === "Second paragraph.") {
        to = pos + "Second".length;
      }
      return true;
    });
    editor.transact((tr) =>
      tr.setSelection(TextSelection.create(tr.doc, from, to)),
    );

    expect(selectionOfDisplay(editor)).toEqual({
      type: "text",
      text: "First paragraph.\nSecond",
      blocks: [
        expect.objectContaining({ id: "p1" }),
        expect.objectContaining({ id: "p2" }),
      ],
    });
  });

  it("gives no block of which no character is selected: a selection that ends at the start of a block, or starts at the end of a block", async ({
    setupEditor,
  }) => {
    const editor = await editorWithMarks(setupEditor);
    /** The start of the text of a block, in the document of the editor. */
    function startOf(text: string): number {
      let start = 0;
      editor.prosemirrorState.doc.descendants((node, pos) => {
        if (node.text === text) {
          start = pos;
        }
        return true;
      });
      return start;
    }
    function select(from: number, to: number) {
      editor.transact((tr) =>
        tr.setSelection(TextSelection.create(tr.doc, from, to)),
      );
    }
    /** The IDs of the blocks of the selection. */
    function selectedBlocks() {
      const selection = selectionOfDisplay(editor);
      if (selection.type !== "text") {
        throw new Error("No text is selected");
      }
      return selection.blocks.map(({ id }) => id);
    }

    // From the start of the first paragraph to the start of the second one.
    select(startOf("First paragraph."), startOf("Second paragraph."));
    expect(selectedBlocks()).toEqual(["p1"]);

    // From the end of the title to the end of the first paragraph.
    select(
      startOf("Title") + "Title".length,
      startOf("First paragraph.") + "First paragraph.".length,
    );
    expect(selectedBlocks()).toEqual(["p1"]);
  });

  it("gives the block of the cursor without its child blocks, and the text before the cursor", async ({
    setupEditor,
  }) => {
    const editor = await editorWithMarks(setupEditor, list);
    selectText(editor, "Item", { cursorAfter: true });

    expect(selectionOfDisplay(editor)).toEqual({
      type: "cursor",
      block: expect.objectContaining({ id: "item", children: [] }),
      textBefore: "Item",
    });
    // In a child block: the child block.
    selectText(editor, "Chi", { cursorAfter: true });
    expect(selectionOfDisplay(editor)).toEqual({
      type: "cursor",
      block: expect.objectContaining({ id: "child" }),
      textBefore: "Chi",
    });
  });

  it("gives a text in a child block without the parent block, and a text in a parent block without its child blocks", async ({
    setupEditor,
  }) => {
    const editor = await editorWithMarks(setupEditor, list);
    selectText(editor, "Chi");

    expect(selectionOfDisplay(editor)).toEqual({
      type: "text",
      text: "Chi",
      blocks: [expect.objectContaining({ id: "child" })],
    });
    selectText(editor, "text");
    expect(selectionOfDisplay(editor)).toEqual({
      type: "text",
      text: "text",
      blocks: [expect.objectContaining({ id: "item", children: [] })],
    });
  });

  it("gives the selection in the proposal document while the editor shows a proposal", async ({
    setupEditor,
  }) => {
    const editor = await editorWithMarks(setupEditor);
    showProposal(editor, titleAndLastParagraph(editor).operations);
    // The display has the removed "Title" and the inserted "A".
    selectText(editor, "TitleA");

    expect(selectionOfDisplay(editor)).toEqual({
      type: "text",
      text: "A",
      blocks: [
        expect.objectContaining({
          id: "title",
          content: [expect.objectContaining({ text: "A" })],
        }),
      ],
    });
    // The display does not change.
    expect(suggestionsOf(editor.prosemirrorState.doc)).toHaveLength(4);
  });

  it("gives the text before the cursor in the proposal document while the editor shows a proposal", async ({
    setupEditor,
  }) => {
    const editor = await editorWithMarks(setupEditor);
    showProposal(editor, titleAndLastParagraph(editor).operations);
    // The display has the removed "Title" and the inserted "A".
    selectText(editor, "TitleA", { cursorAfter: true });

    expect(selectionOfDisplay(editor)).toEqual({
      type: "cursor",
      block: expect.objectContaining({
        id: "title",
        content: [expect.objectContaining({ text: "A" })],
      }),
      textBefore: "A",
    });
  });

  it("gives the blocks around an empty block of the cursor in the proposal document while the editor shows a proposal", async ({
    setupEditor,
  }) => {
    const editor = await editorWithMarks(setupEditor, [
      { id: "title", type: "heading", content: "Title" },
      { id: "empty", type: "paragraph" },
      { id: "p1", type: "paragraph", content: "First paragraph." },
    ]);
    // The proposal removes the title: the display shows it as a removal.
    const proposal = proposalWithEntry(editor, (proposalEditor) => {
      const [, empty, p1] = proposalEditor.document;
      return valid(computeOperations(proposalEditor, { document: [empty, p1] }))
        .operations;
    });
    showProposal(editor, proposalChanges(editor, proposal));
    editor.setTextCursorPosition("empty", "start");

    expect(selectionOfDisplay(editor)).toEqual({
      type: "emptyBlock",
      before: undefined,
      after: expect.objectContaining({ id: "p1" }),
    });
  });

  it("gives the place of a selected text that the proposal removes as the cursor", async ({
    setupEditor,
  }) => {
    const editor = await editorWithMarks(setupEditor);
    showProposal(editor, titleAndLastParagraph(editor).operations);
    selectText(editor, "Title");

    expect(selectionOfDisplay(editor)).toEqual({
      type: "cursor",
      block: expect.objectContaining({ id: "title" }),
      textBefore: "",
    });
  });
});

describe("clearProposal", () => {
  it("removes the display: the editor shows its document again", async ({
    setupEditor,
  }) => {
    const editor = await editorWithMarks(setupEditor);
    const { proposal, operations } = titleAndLastParagraph(editor);
    showProposal(editor, operations);

    clearProposal(editor);

    expect(suggestionsOf(editor.prosemirrorState.doc)).toEqual([]);
    expect(editor.document).toEqual(proposal.origin);
  });

  it("gives a block whose type and alignment changed its previous alignment again", async ({
    setupEditor,
  }) => {
    const editor = await editorWithMarks(setupEditor, formattedDocument);
    const origin = editor.document;
    const proposal = proposalWithEntry(editor, (proposalEditor) => {
      const block = proposalEditor.document[2];
      return valid(
        computeOperations(proposalEditor, {
          document: proposalEditor.document.map((each) =>
            each.id === block.id
              ? {
                  ...block,
                  type: "heading",
                  props: { ...block.props, textAlignment: "right", level: 2 },
                }
              : each,
          ) as PartialBlock[],
        }),
      ).operations;
    });
    showProposal(editor, proposalChanges(editor, proposal));

    clearProposal(editor);

    expect(editor.document).toEqual(origin);
  });

  it("gives each block its document form again, also a block whose type changed", async ({
    setupEditor,
  }) => {
    const editor = await editorWithMarks(setupEditor, formattedDocument);
    const origin = editor.document;
    showProposal(editor, changeOfEachKind(editor).operations);

    clearProposal(editor);

    expect(editor.document).toEqual(origin);
  });
});
