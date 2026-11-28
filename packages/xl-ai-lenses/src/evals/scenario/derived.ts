import {
  BlockNoteEditor,
  type Block,
  type PartialBlock,
} from "@blocknote/core";

import { withoutIds } from "./documentText.js";
import { Checks, type Need, type Scenario } from "./scenario.js";

// The short form of a case: a document, a request, and the document that a
// correct agent gives. The check compares the result with that expected
// document exactly (block IDs excepted), thus a case needs no check code.

type AnyEditor = BlockNoteEditor<any, any, any>;
type AnyBlock = Block<any, any, any>;
type Document = PartialBlock<any, any, any>[];

export type DerivedCase = {
  name: string;
  tags: string[];
  source: string;
  document: Document;
  prompt: string;
  /** The data that the change needs, if a toolkit can lack it (see `Scenario`). */
  needs?: Need;
  /**
   * The expected document: the complete document as data (a block that does
   * not change keeps its ID), or the edit that makes it from `document`.
   */
  expected: Document | ((editor: AnyEditor) => void);
};

/** The expected document of a case, as the editor has it. */
export function expectedDocument(derived: DerivedCase): AnyBlock[] {
  if (typeof derived.expected !== "function") {
    return load(derived.expected).document;
  }
  const editor = load(derived.document);
  derived.expected(editor);
  return editor.document;
}

/** The case with a check that compares the result with the expected document. */
export function derivedScenario(derived: DerivedCase): Scenario {
  return {
    name: derived.name,
    tags: derived.tags,
    source: derived.source,
    document: derived.document,
    prompt: derived.prompt,
    needs: derived.needs,
    check({ before, after }) {
      const expected = expectedDocument(derived);
      const checks = new Checks();
      checks.preserve(before, after, changedIds(before, expected));
      const want = JSON.stringify(withoutIds(expected));
      const got = JSON.stringify(withoutIds(after));
      checks.require(
        want === got,
        want === got
          ? "the document is equal to the expected document"
          : `the document is different from the expected document\n  expected: ${want}\n  actual:   ${got}`,
      );
      return checks.result();
    },
  };
}

function load(document: Document): AnyEditor {
  return BlockNoteEditor.create({
    initialContent: document,
    // The documents of the cases have no empty block at the end.
    trailingBlock: false,
  });
}

/**
 * The IDs of the blocks of `before` that the expected document changes,
 * removes or moves. A block moved if its place among the blocks that stay is
 * different.
 */
export function changedIds(before: AnyBlock[], expected: AnyBlock[]): string[] {
  const stays = new Set(expected.map((block) => block.id));
  const orderBefore = before
    .map((block) => block.id)
    .filter((id) => stays.has(id));
  const orderExpected = expected
    .map((block) => block.id)
    .filter((id) => orderBefore.includes(id));
  return before
    .filter((block) => {
      const then = expected.find((candidate) => candidate.id === block.id);
      return (
        JSON.stringify(then) !== JSON.stringify(block) ||
        orderBefore.indexOf(block.id) !== orderExpected.indexOf(block.id)
      );
    })
    .map((block) => block.id);
}
