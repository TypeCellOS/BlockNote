import { type Block, BlockNoteEditor } from "@blocknote/core";

import type { CheckResult, Scenario } from "./scenario.js";

// For the tests of the checks of the cases: a test gives a check the
// document that an agent could leave, without a run of an agent.

type AnyBlock = Block<any, any, any>;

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
