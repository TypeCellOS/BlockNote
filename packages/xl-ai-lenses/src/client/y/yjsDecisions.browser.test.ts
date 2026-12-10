import {
  type Block,
  BlockNoteEditor,
  type PartialBlock,
} from "@blocknote/core";
import {
  blocksToYDoc,
  SuggestionsExtension,
  withCollaboration,
  yfragmentToBlocks,
} from "@blocknote/core/y";
import { updateYDoc } from "@blocknote/xl-ai/text-lens/y";
import * as Y from "@y/y";
import { describe, expect, type TestContext } from "vite-plus/test";

import type { SetupEditor } from "../../../../../tests/src/commands/browser/setupEditor.js";
import {
  rowsOf,
  tableOf,
  testDocument,
  textsOf,
  valid,
} from "../../testUtil.js";

// A probe of the functions of Yjs 14 that the Yjs 14 mode uses for a review.
// The agent writes into a suggestion document with the lens, as the agent
// user. An editor shows the difference of the main document and the
// suggestion document. A decision on one area is a decision of Yjs on a
// range: Yjs decides the full run of adjacent suggestions around it, which
// is the area of the review (changes with no unchanged text between them).

const FRAGMENT = "doc";

type Fixtures = {
  setupEditor: SetupEditor;
  onTestFinished: TestContext["onTestFinished"];
};

/**
 * The main document with the test document, its suggestion document, and an
 * editor that shows the difference of the two. Each local change of the
 * suggestion document is a change of the agent user.
 */
async function setup({ setupEditor, onTestFinished }: Fixtures) {
  const seed = BlockNoteEditor.create();
  const main = blocksToYDoc(seed, testDocument, FRAGMENT);
  const suggestion = new Y.Doc({ isSuggestionDoc: true });
  Y.applyUpdateV2(suggestion, Y.encodeStateAsUpdateV2(main));
  const attributions = attributeLocalChanges(suggestion, "agent");
  const renderer = Y.createDiffRenderer(main, suggestion, { attributions });
  onTestFinished(() => {
    renderer.destroy();
    suggestion.destroy();
    main.destroy();
  });

  const { editor } = await setupEditor({
    mountType: "dom",
    ...withCollaboration({
      extensions: [],
      collaboration: {
        fragment: main.get(FRAGMENT),
        suggestionDoc: suggestion,
        renderer,
        provider: undefined,
        user: { name: "User", color: "#000000" },
      },
    }),
  });
  const suggestions = editor.getExtension(SuggestionsExtension);
  if (suggestions === undefined) {
    throw new Error("The editor has no suggestions extension");
  }
  // Suggestion mode: a change of the suggestion document stays a suggestion.
  // Without it, the renderer passes each change on to the main document.
  suggestions.enableSuggestions();

  return {
    editor,
    suggestions,
    /** The agent writes these texts into the blocks of the suggestion document. */
    agentWrites: (texts: string[]) => {
      const fragment = suggestion.get(FRAGMENT);
      const blocks = yfragmentToBlocks(editor, fragment).map(
        (block, index) => ({ ...block, content: texts[index] }),
      );
      valid(updateYDoc(editor, fragment, { document: blocks }));
    },
    /** The agent writes the blocks that `change` gives for the blocks of the suggestion document. */
    agentWritesBlocks: (
      change: (blocks: Block<any, any, any>[]) => PartialBlock<any, any, any>[],
    ) => {
      const fragment = suggestion.get(FRAGMENT);
      const document = change(yfragmentToBlocks(editor, fragment));
      valid(updateYDoc(editor, fragment, { document }));
    },
    mainBlocks: () => yfragmentToBlocks(editor, main.get(FRAGMENT)),
    mainTexts: () => textsOf(yfragmentToBlocks(editor, main.get(FRAGMENT))),
    suggestionTexts: () =>
      textsOf(yfragmentToBlocks(editor, suggestion.get(FRAGMENT))),
  };
}

/**
 * Records each local change of the document as a change of the user (as
 * the suggestion examples of core do): the editor then shows the author of
 * each suggestion.
 */
function attributeLocalChanges(doc: Y.Doc, userId: string): Y.ContentMap {
  const attributions = Y.createContentMap();
  doc.on("beforeObserverCalls", (tr) => {
    if (!tr.local) {
      return;
    }
    if (!tr.insertSet.isEmpty()) {
      Y.insertIntoIdMap(
        attributions.inserts,
        Y.createIdMapFromIdSet(tr.insertSet, [
          Y.createContentAttribute("insert", userId),
        ]),
      );
    }
    if (!tr.deleteSet.isEmpty()) {
      Y.insertIntoIdMap(
        attributions.deletes,
        Y.createIdMapFromIdSet(tr.deleteSet, [
          Y.createContentAttribute("delete", userId),
        ]),
      );
    }
  });
  return attributions;
}

const suggestionMarks = new Set([
  "y-attributed-insert",
  "y-attributed-delete",
  "y-attributed-format",
]);

/**
 * The areas that the editor shows: the ranges of text with a suggestion
 * mark, with no unchanged text between them, in the sequence of the
 * document.
 */
function areasOf(editor: BlockNoteEditor<any, any, any>) {
  const areas: { from: number; to: number }[] = [];
  editor.prosemirrorState.doc.descendants((node, pos) => {
    if (
      !node.isText ||
      !node.marks.some((mark) => suggestionMarks.has(mark.type.name))
    ) {
      return;
    }
    const last = areas.at(-1);
    if (last !== undefined && last.to === pos) {
      last.to = pos + node.nodeSize;
    } else {
      areas.push({ from: pos, to: pos + node.nodeSize });
    }
  });
  return areas;
}

/**
 * The positions of the blocks that the editor shows as new or as removed:
 * the blocks with an insert mark or a delete mark. With `rows`, the
 * positions of the rows of a table with such a mark.
 */
function changedBlocksOf(
  editor: BlockNoteEditor<any, any, any>,
  nodes: "blocks" | "rows" = "blocks",
) {
  const positions: number[] = [];
  editor.prosemirrorState.doc.descendants((node, pos) => {
    const isNode =
      nodes === "rows"
        ? node.type.spec.tableRole === "row"
        : node.type.isInGroup("bnBlock");
    const changed =
      isNode &&
      node.marks.some((mark) =>
        ["y-attributed-insert", "y-attributed-delete"].includes(mark.type.name),
      );
    if (changed) {
      positions.push(pos);
    }
    return !changed;
  });
  return positions;
}

describe("the decisions of Yjs 14 on one area", () => {
  it("shows a write of the agent as one area: the main document does not change", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { editor, agentWrites, mainTexts, suggestionTexts } = await setup({
      setupEditor,
      onTestFinished,
    });

    agentWrites(["Title", "First text.", "Second paragraph."]);

    await expect.poll(() => areasOf(editor)).toHaveLength(1);
    expect(mainTexts()).toEqual([
      "Title",
      "First paragraph.",
      "Second paragraph.",
    ]);
    expect(suggestionTexts()).toEqual([
      "Title",
      "First text.",
      "Second paragraph.",
    ]);
  });

  it("accepts one area: only its change goes into the main document", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { editor, suggestions, agentWrites, mainTexts } = await setup({
      setupEditor,
      onTestFinished,
    });
    agentWrites(["Title", "First text.", "Second text."]);
    await expect.poll(() => areasOf(editor)).toHaveLength(2);

    suggestions.applySuggestion(areasOf(editor)[0].from);

    await expect.poll(() => areasOf(editor)).toHaveLength(1);
    expect(mainTexts()).toEqual(["Title", "First text.", "Second paragraph."]);
  });

  it("rejects one area: its change goes, and the main document does not change", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { editor, suggestions, agentWrites, mainTexts, suggestionTexts } =
      await setup({ setupEditor, onTestFinished });
    agentWrites(["Title", "First text.", "Second text."]);
    await expect.poll(() => areasOf(editor)).toHaveLength(2);

    suggestions.revertSuggestion(areasOf(editor)[0].from);

    await expect.poll(() => areasOf(editor)).toHaveLength(1);
    expect(suggestionTexts()).toEqual([
      "Title",
      "First paragraph.",
      "Second text.",
    ]);
    expect(mainTexts()).toEqual([
      "Title",
      "First paragraph.",
      "Second paragraph.",
    ]);
  });

  it("rejects a deletion: the text comes back (as a copy, until Yjs has revertible deletions)", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { editor, suggestions, agentWrites, mainTexts, suggestionTexts } =
      await setup({ setupEditor, onTestFinished });
    agentWrites(["Title", "First.", "Second paragraph."]);
    await expect.poll(() => areasOf(editor)).toHaveLength(1);

    suggestions.revertSuggestion(areasOf(editor)[0].from);

    await expect.poll(() => areasOf(editor)).toHaveLength(0);
    expect(suggestionTexts()).toEqual([
      "Title",
      "First paragraph.",
      "Second paragraph.",
    ]);
    expect(mainTexts()).toEqual([
      "Title",
      "First paragraph.",
      "Second paragraph.",
    ]);
  });

  // The case of the rehearsal with wrong text: two tool calls on the same
  // text. In the review of areas, they are one area.
  it("gives two writes on the same text one area: a reject gives the first text", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { editor, suggestions, agentWrites, mainTexts, suggestionTexts } =
      await setup({ setupEditor, onTestFinished });
    agentWrites(["Title", "Opening paragraph.", "Second paragraph."]);
    agentWrites(["Title", "Initial paragraph.", "Second paragraph."]);
    await expect.poll(() => areasOf(editor)).toHaveLength(1);

    suggestions.revertSuggestion(areasOf(editor)[0].from);

    await expect.poll(() => areasOf(editor)).toHaveLength(0);
    expect(suggestionTexts()).toEqual([
      "Title",
      "First paragraph.",
      "Second paragraph.",
    ]);
    expect(mainTexts()).toEqual([
      "Title",
      "First paragraph.",
      "Second paragraph.",
    ]);
  });

  it("gives two writes on the same text one area: an accept gives the last text", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { editor, suggestions, agentWrites, mainTexts } = await setup({
      setupEditor,
      onTestFinished,
    });
    agentWrites(["Title", "Opening paragraph.", "Second paragraph."]);
    agentWrites(["Title", "Initial paragraph.", "Second paragraph."]);
    await expect.poll(() => areasOf(editor)).toHaveLength(1);

    suggestions.applySuggestion(areasOf(editor)[0].from);

    await expect.poll(() => areasOf(editor)).toHaveLength(0);
    expect(mainTexts()).toEqual([
      "Title",
      "Initial paragraph.",
      "Second paragraph.",
    ]);
  });
});

// For Yjs, a new block and a removed block are one suggestion each: the
// block, not its text. A decision at a place in the text of such a block
// changes nothing. Thus the Yjs 14 mode decides such a block at the
// position of the block.
describe("the decisions of Yjs 14 at the position of a new block or a removed block", () => {
  const all = ["Title", "First paragraph.", "Second paragraph."];

  /** The blocks with a new paragraph after the first paragraph. */
  function withNewBlock([title, p1, p2]: Block<any, any, any>[]) {
    return [title, p1, { type: "paragraph", content: "A new paragraph." }, p2];
  }

  /** The blocks without the first paragraph. */
  function withoutFirstParagraph([title, , p2]: Block<any, any, any>[]) {
    return [title, p2];
  }

  it("accepts a new block: the main document gets it", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { editor, suggestions, agentWritesBlocks, mainTexts } = await setup({
      setupEditor,
      onTestFinished,
    });
    agentWritesBlocks(withNewBlock);
    await expect.poll(() => changedBlocksOf(editor)).toHaveLength(1);

    suggestions.applySuggestion(changedBlocksOf(editor)[0]);

    await expect.poll(() => changedBlocksOf(editor)).toHaveLength(0);
    expect(mainTexts()).toEqual([
      "Title",
      "First paragraph.",
      "A new paragraph.",
      "Second paragraph.",
    ]);
  });

  it("rejects a new block: it goes from the suggestion document", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const {
      editor,
      suggestions,
      agentWritesBlocks,
      mainTexts,
      suggestionTexts,
    } = await setup({ setupEditor, onTestFinished });
    agentWritesBlocks(withNewBlock);
    await expect.poll(() => changedBlocksOf(editor)).toHaveLength(1);

    suggestions.revertSuggestion(changedBlocksOf(editor)[0]);

    await expect.poll(() => changedBlocksOf(editor)).toHaveLength(0);
    expect(suggestionTexts()).toEqual(all);
    expect(mainTexts()).toEqual(all);
  });

  it("accepts a removed block: it goes from the main document", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { editor, suggestions, agentWritesBlocks, mainTexts } = await setup({
      setupEditor,
      onTestFinished,
    });
    agentWritesBlocks(withoutFirstParagraph);
    await expect.poll(() => changedBlocksOf(editor)).toHaveLength(1);

    suggestions.applySuggestion(changedBlocksOf(editor)[0]);

    await expect.poll(() => changedBlocksOf(editor)).toHaveLength(0);
    expect(mainTexts()).toEqual(["Title", "Second paragraph."]);
  });

  // A defect of Yjs (`@y/y` 14.0.0-rc.26): after this reject, the main
  // document and the suggestion document are "Title", "Second paragraph.".
  // The reject removes the block from the main document too. Thus the Yjs
  // 14 mode does not use this reject for a removed block (see
  // `areaBlocks.ts`). When this test passes, Yjs can revert the removal of
  // a block, and that code can go.
  it.fails("KNOWN: rejects a removed block: the two documents have the block", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const {
      editor,
      suggestions,
      agentWritesBlocks,
      mainTexts,
      suggestionTexts,
    } = await setup({ setupEditor, onTestFinished });
    agentWritesBlocks(withoutFirstParagraph);
    await expect.poll(() => changedBlocksOf(editor)).toHaveLength(1);

    suggestions.revertSuggestion(changedBlocksOf(editor)[0]);

    await expect.poll(() => changedBlocksOf(editor)).toHaveLength(0);
    expect(mainTexts()).toEqual(all);
    expect(suggestionTexts()).toEqual(all);
  });

  // A defect of Yjs (`@y/y` 14.0.0-rc.26): after this reject, the two
  // documents have a row without text in the place of the removed row.
  // Thus the Yjs 14 mode has no reject for a removed row (see
  // `decisions.ts`). When this test passes, that reject can use Yjs.
  it.fails("KNOWN: rejects a removed row of a table: the two documents have the row", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { editor, suggestions, agentWritesBlocks, mainBlocks } = await setup({
      setupEditor,
      onTestFinished,
    });
    const two = [
      ["A", "B"],
      ["C", "D"],
    ];
    // The main document gets a table with two rows.
    agentWritesBlocks((blocks) => [...blocks, tableOf(two)]);
    await expect.poll(() => changedBlocksOf(editor)).toHaveLength(1);
    suggestions.applyAllSuggestions();
    await expect.poll(() => changedBlocksOf(editor)).toHaveLength(0);
    // The agent removes the second row.
    agentWritesBlocks((blocks) => [
      ...blocks.slice(0, -1),
      tableOf([["A", "B"]]),
    ]);
    await expect.poll(() => changedBlocksOf(editor, "rows")).toHaveLength(1);

    suggestions.revertSuggestion(changedBlocksOf(editor, "rows")[0]);

    await expect.poll(() => changedBlocksOf(editor, "rows")).toHaveLength(0);
    expect(rowsOf(mainBlocks())).toEqual(two);
  });
});
