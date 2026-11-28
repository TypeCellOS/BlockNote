import { codeScenarios } from "./code.js";
import { conversationScenarios } from "./conversations.js";
import { docsPageScenarios } from "./docsPages.js";
import { longDocumentScenarios } from "./longDocument.js";
import type { Scenario } from "../scenario/scenario.js";
import { structureScenarios } from "./structure.js";
import { tableScenarios } from "./tables.js";
import { writtenDocumentScenarios } from "./writtenDocuments.js";

// The suites of the evals. A suite is a list of cases that the agent must
// do: the part of its cases that pass is its accuracy.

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
} satisfies Record<string, Scenario[]>;
