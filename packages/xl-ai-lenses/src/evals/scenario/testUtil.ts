import { type Block, BlockNoteEditor } from "@blocknote/core";

import { textOf } from "./documentText.js";
import type { CheckResult, Scenario } from "./scenario.js";

// For the tests of the checks of the cases: a test gives a check the
// document that an agent could leave, without a run of an agent.

type AnyBlock = Block<any, any, any>;
type AnyEditor = BlockNoteEditor<any, any, any>;

/** The document of a case at its start, as an editor has it. */
export function startDocument(scenario: Scenario): AnyBlock[] {
  return BlockNoteEditor.create({
    initialContent: scenario.document,
    trailingBlock: false,
  }).document;
}

/** The result of the check of a case, for the document `after` at the end of its requests. */
export function checkCase(scenario: Scenario, after: AnyBlock[]): CheckResult {
  return scenario.check({
    before: startDocument(scenario),
    after,
    requests: [],
  });
}

/**
 * One request of a case with more than one request: what the user does
 * before it (a decision, or a change by hand), what the agent does, and the
 * answer of the agent.
 */
export type Step = {
  user?: (editor: AnyEditor) => void;
  agent?: (editor: AnyEditor) => void;
  answer?: string;
};

/**
 * The result of the check of a case for the requests of an agent, made
 * with the editor API in the place of a run.
 */
export function checkSteps(scenario: Scenario, steps: Step[]): CheckResult {
  const editor = BlockNoteEditor.create({
    initialContent: scenario.document,
    trailingBlock: false,
  });
  const before = editor.document;
  const requests = steps.map(({ user, agent, answer }) => {
    // A decision or a change of the user is not a change of the request.
    user?.(editor);
    const documentBefore = JSON.stringify(editor.document);
    agent?.(editor);
    return {
      answer: answer ?? "Done.",
      changed: JSON.stringify(editor.document) !== documentBefore,
      document: editor.document,
    };
  });
  return scenario.check({ before, after: editor.document, requests });
}

/** Replaces a text in the block. */
export function replaceIn(
  editor: AnyEditor,
  id: string,
  old: string,
  text: string,
) {
  editor.updateBlock(id, {
    content: textOf(editor.document, id).replace(old, text),
  });
}

/** Adds a text at the end of the block. */
export function addTo(editor: AnyEditor, id: string, text: string) {
  editor.updateBlock(id, { content: textOf(editor.document, id) + text });
}
