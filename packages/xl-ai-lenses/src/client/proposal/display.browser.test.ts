import type { Block, BlockNoteEditor, PartialBlock } from "@blocknote/core";
import {
  type BlockOperation,
  computeOperations,
} from "@blocknote/xl-ai/text-lens";
import { describe, expect } from "vite-plus/test";

import type { SetupEditor } from "../../../../../tests/src/commands/browser/setupEditor.js";
import { proposalChanges } from "../../proposal/index.js";
import {
  operationsForTexts,
  proposalWithBatch,
  suggestionsOf,
  testDocument,
  textsOf,
  valid,
} from "../../testUtil.js";
import { clearProposal, mainDocumentOf, showProposal } from "./display.js";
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
 * The changes of a proposal for `formattedDocument` with each kind of
 * change, in five areas: (1) a new level of the title, (2) the centered red
 * paragraph becomes a centered red heading, (3) and (4) two text changes in
 * one paragraph, (5) a block that the proposal removes, with a new block in
 * its place.
 */
function changeOfEachKind(
  editor: BlockNoteEditor<any, any, any>,
): BlockOperation[] {
  const proposal = proposalWithBatch(editor, (proposalEditor) => {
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
  return proposalChanges(editor, proposal);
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
  const proposal = proposalWithBatch(editor, (proposalEditor) =>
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
    const proposal = proposalWithBatch(editor, (proposalEditor) => {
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
    const proposal = proposalWithBatch(editor, (proposalEditor) => {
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

    showProposal(editor, changeOfEachKind(editor));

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
      "The editor shows a proposal already",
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

    showProposal(editor, changeOfEachKind(editor));

    expect(mainDocumentOf(editor)).toEqual(origin);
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
    const proposal = proposalWithBatch(editor, (proposalEditor) => {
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
    showProposal(editor, changeOfEachKind(editor));

    clearProposal(editor);

    expect(editor.document).toEqual(origin);
  });
});
