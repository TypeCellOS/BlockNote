import { BlockNoteEditor, type Block } from "@blocknote/core";
import { describe, expect } from "vite-plus/test";

import type { Scenario } from "../scenario/scenario.js";
import { checkCase, startDocument } from "../scenario/testUtil.js";
import { writtenDocumentScenarios } from "./writtenDocuments.js";

// Most cases of this suite have an exact expected document, which needs no
// test. These tests are for the two cases where more than one result is
// correct, or where the check is hand-written.

type AnyBlock = Block<any, any, any>;
type AnyEditor = BlockNoteEditor<any, any, any>;

function caseNamed(name: string): Scenario {
  const found = writtenDocumentScenarios.find(
    (scenario) => scenario.name === `written document: ${name}`,
  );
  if (found === undefined) {
    throw new Error(`The suite has no case with the name "${name}".`);
  }
  return found;
}

/** The document of a case after an edit, as an agent could leave it. */
function after(scenario: Scenario, edit: (editor: AnyEditor) => void) {
  const editor = BlockNoteEditor.create({
    initialContent: scenario.document,
    trailingBlock: false,
  });
  edit(editor);
  return editor.document as AnyBlock[];
}

/** The blocks from the block with the first ID up to the block before the second ID. */
function between(editor: AnyEditor, from: string, to: string): AnyBlock[] {
  const blocks = editor.document as AnyBlock[];
  return blocks.slice(
    blocks.findIndex((block) => block.id === from),
    blocks.findIndex((block) => block.id === to),
  );
}

/** Removes the blocks and puts copies of them, with new IDs, at a place. */
function moveWithNewIds(
  editor: AnyEditor,
  blocks: AnyBlock[],
  reference: string,
  placement: "before" | "after",
) {
  editor.removeBlocks(blocks);
  editor.insertBlocks(
    blocks.map(({ id: _id, ...block }) => block),
    reference,
    placement,
  );
}

describe("written document cases", () => {
  const move = caseNamed(
    "moves a section with its subsections after another section",
  );

  it("the move case passes if the agent moves the section of the request, with new IDs", () => {
    const result = checkCase(
      move,
      after(move, (editor) => {
        const updates = between(editor, "updates", "decisions");
        const lastDecision = between(editor, "decisions", "actions").at(-1)!;
        moveWithNewIds(editor, updates, lastDecision.id, "after");
      }),
    );

    expect(result.requirements.filter((entry) => !entry.pass)).toEqual([]);
    expect(result.preserved).toBe(1);
  });

  it("the move case passes if the agent moves the other section, with new IDs", () => {
    const result = checkCase(
      move,
      after(move, (editor) => {
        const decisions = between(editor, "decisions", "actions");
        moveWithNewIds(editor, decisions, "updates", "before");
      }),
    );

    expect(result.requirements.filter((entry) => !entry.pass)).toEqual([]);
    expect(result.preserved).toBe(1);
  });

  const conversation = caseNamed("a conversation of six requests");
  const item = {
    type: "bulletListItem",
    content: "The April release has no new feature for the campaign.",
  };
  /** The six requests as a correct agent does them. */
  const requests = [
    { answer: "6", changed: false },
    { answer: "Done.", changed: true },
    { answer: "Done.", changed: true },
    { answer: "Done.", changed: true },
    { answer: "Done.", changed: true },
    { answer: "The list of decisions has one new item.", changed: false },
    // The check of the conversation does not read the document of a request.
  ].map((request) => ({ ...request, document: [] }));

  it("the conversation case passes if the new item is the first item of the list", () => {
    const result = conversation.check({
      before: startDocument(conversation),
      after: after(conversation, (editor) =>
        editor.insertBlocks([item], "decisions", "after"),
      ),
      requests,
    });

    expect(result.requirements.filter((entry) => !entry.pass)).toEqual([]);
    expect(result.preserved).toBe(1);
  });

  it("the conversation case fails if the new item is at the end of the list, or if the heading keeps its new name", () => {
    const atTheEnd = conversation.check({
      before: startDocument(conversation),
      after: after(conversation, (editor) =>
        editor.insertBlocks([item], "actions", "before"),
      ),
      requests,
    });
    const renamed = conversation.check({
      before: startDocument(conversation),
      after: after(conversation, (editor) => {
        editor.insertBlocks([item], "decisions", "after");
        editor.updateBlock("decisions", { content: "Agreed" });
      }),
      requests,
    });

    expect(atTheEnd.pass).toBe(false);
    expect(renamed.pass).toBe(false);
  });
});
