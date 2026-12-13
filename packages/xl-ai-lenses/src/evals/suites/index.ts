import { codeScenarios } from "./code.js";
import { conversationScenarios } from "./conversations.js";
import { cursorScenarios } from "./cursor.js";
import { decisionScenarios } from "./decisions.js";
import { decisionHoldOutScenarios } from "./decisionsHoldOut.js";
import { docsPageScenarios } from "./docsPages.js";
import { longDocumentScenarios } from "./longDocument.js";
import type { Scenario } from "../scenario/scenario.js";
import { structureScenarios } from "./structure.js";
import { tableScenarios } from "./tables.js";
import { writtenDocumentScenarios } from "./writtenDocuments.js";

// The suites of the evals. A suite is a list of cases that the agent must
// do: the part of its cases that pass is its accuracy.

const DECISIONS_GOAL =
  "The agent acts correctly on the state of the document and on what the user did (an accept, a reject, a change by hand), when it reads only the document with its open changes applied: it gets no text about the decisions, and no marks for inserted and removed text.";

/** What the two kinds of case mean (see `CASE_KINDS`), for the page of the collection. */
const CASE_KINDS_NOTE =
  "Each case has one of two tags. `realistic`: a user of the editor has this conversation in normal use. `probe`: the case measures what the agent knows about the decisions, and a user would not normally ask it, because the page shows the open changes. The tags are a judgment of 1 December 2026: there is no data of real sessions yet.";

export const suites = {
  /** Changes to a table: cells, rows, columns, a table of 30 rows. */
  tables: tableScenarios,
  /** Changes to the type, the props, the order and the nesting of blocks. */
  structure: structureScenarios,
  /** Changes to code blocks, also one line in a block of 60 lines. */
  code: codeScenarios,
  /** Ten requests on one document in one session, and an undo after each type of change. */
  conversations: conversationScenarios,
  /** Real docs pages of 41 to 52 blocks: structure, many blocks, a table, a long conversation. */
  docsPages: docsPageScenarios,
  /** Documents written for the evals, of 50 to 66 blocks: the task types of the docs pages. */
  writtenDocuments: writtenDocumentScenarios,
  /** One document of 392 blocks: what a large document costs. One case has a second writer. */
  longDocument: longDocumentScenarios,
  /** Two requests with decisions of the user between them (see `goals`). */
  decisions: decisionScenarios,
  /** The same goal as `decisions`, with cases that no text of an experiment was written for. */
  decisionsHoldOut: decisionHoldOutScenarios,
  /** Requests about the place of the cursor, mostly in an empty block (see `goals`). */
  cursor: cursorScenarios,
} satisfies Record<string, Scenario[]>;

/**
 * The goal of a suite in one sentence, for the page of the collection
 * (`CASES.md`), for a suite that measures one ability of the agent.
 */
export const goals: Partial<Record<keyof typeof suites, string>> = {
  decisions: `${DECISIONS_GOAL} ${CASE_KINDS_NOTE}`,
  decisionsHoldOut: `${DECISIONS_GOAL} These cases are a hold-out: no text of an experiment about the decisions was written for them or changed for them. ${CASE_KINDS_NOTE}`,
  cursor:
    "The agent writes new text at the place of the cursor, also if the cursor is in an empty block, which the markdown of the document does not show. The request comes from the AI menu: the text of a default item of the menu, or a text that the user types.",
};
