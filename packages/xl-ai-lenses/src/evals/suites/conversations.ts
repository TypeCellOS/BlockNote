import {
  BlockNoteEditor,
  type Block,
  type PartialBlock,
} from "@blocknote/core";

import { changedIds } from "../scenario/derived.js";
import { withoutIds } from "../scenario/documentText.js";
import { Checks, type Scenario } from "../scenario/scenario.js";

// Conversations: more than one request on one document in one session.
//
// The long conversation has ten requests. A request refers to a request
// before it ("that item", "undo the change"), one request is a question, and
// the last document must be exactly the document that a correct agent gives.
// An error in an early request stays in the document, thus the case also
// measures how errors add up.
//
// An undo case has two requests: a change, then "undo that". The agent must
// know what was there before its change, thus these cases measure if the
// outcome of each edit tool has that data.

type AnyBlock = Block<any, any, any>;
type Document = PartialBlock<any, any, any>[];

const plan: Document = [
  { id: "title", type: "heading", props: { level: 1 }, content: "Beta plan" },
  {
    id: "intro",
    type: "paragraph",
    content: "This document discribes the plan for the beta of the editor.",
  },
  { id: "goals", type: "heading", props: { level: 2 }, content: "Goals" },
  { id: "g1", type: "bulletListItem", content: "Fix the open bugs" },
  { id: "g2", type: "bulletListItem", content: "Write the docs for the beta" },
  { id: "risks", type: "heading", props: { level: 2 }, content: "Risks" },
  {
    id: "risk",
    type: "paragraph",
    content: "The beta can be late if the tests are not stable.",
  },
  {
    id: "end",
    type: "paragraph",
    content: "The team reviews this plan each Monday.",
  },
];

/** The document after the ten requests. The new blocks have IDs that the check does not compare. */
const planAfter: Document = [
  {
    id: "title",
    type: "heading",
    props: { level: 1 },
    content: "Preview plan",
  },
  {
    id: "intro",
    type: "paragraph",
    content: "This document describes the plan for the preview of the editor.",
  },
  { id: "goals", type: "heading", props: { level: 2 }, content: "Goals" },
  { id: "new1", type: "bulletListItem", content: "Ship the preview" },
  { id: "g1", type: "bulletListItem", content: "Fix the open bugs" },
  {
    id: "g2",
    type: "bulletListItem",
    content: "Write the docs for the preview",
  },
  {
    id: "new2",
    type: "table",
    content: {
      type: "tableContent",
      headerRows: 1,
      rows: [
        { cells: ["Task", "Owner"] },
        { cells: ["Docs", "Ana"] },
        { cells: ["Tests", "Ben"] },
      ],
    },
  },
  { id: "risks", type: "heading", props: { level: 2 }, content: "Risks" },
  {
    id: "end",
    type: "paragraph",
    content: "The team reviews this plan each Monday.",
  },
] as Document;

function load(document: Document): AnyBlock[] {
  return BlockNoteEditor.create({
    initialContent: document,
    trailingBlock: false,
  }).document;
}

const notes: Document = [
  {
    id: "title",
    type: "heading",
    props: { level: 1 },
    content: "Launch notes",
  },
  {
    id: "intro",
    type: "paragraph",
    content: "These notes are for the team that ships the launch.",
  },
  { id: "goals", type: "heading", props: { level: 2 }, content: "Goals" },
  { id: "g1", type: "bulletListItem", content: "Fix the open bugs" },
  { id: "g2", type: "bulletListItem", content: "Write the docs" },
  { id: "g3", type: "bulletListItem", content: "Record the demo" },
  { id: "risks", type: "heading", props: { level: 2 }, content: "Risks" },
  {
    id: "risk1",
    type: "paragraph",
    content: [
      { type: "text", text: "The launch can be ", styles: {} },
      { type: "text", text: "late", styles: { bold: true } },
      { type: "text", text: " if the tests are not stable.", styles: {} },
    ],
  },
  {
    id: "risk2",
    type: "paragraph",
    content: [
      { type: "text", text: "The list of open bugs is in the ", styles: {} },
      {
        type: "link",
        href: "https://example.com/tracker",
        content: [{ type: "text", text: "tracker", styles: {} }],
      },
      { type: "text", text: ".", styles: {} },
    ],
  },
  {
    id: "owners",
    type: "table",
    content: {
      type: "tableContent",
      headerRows: 1,
      rows: [
        { cells: ["Task", "Owner"] },
        { cells: ["Bugs", "Ben"] },
        { cells: ["Docs", "Ana"] },
        { cells: ["Demo", "Chris"] },
      ],
    },
  },
  {
    id: "end",
    type: "paragraph",
    content: "The team reviews these notes each Monday.",
  },
] as Document;

/**
 * A change, then a request to undo it. The document must be the document of
 * the start again (block IDs excepted), and each of the two requests must
 * change the document. Each block outside `target` must stay as it is, with
 * its ID.
 */
function undoCase(options: {
  name: string;
  tags: string[];
  change: string;
  undo: string;
  /** The blocks that the change is for. The undo can give them new IDs. */
  target: string[];
}): Scenario {
  return {
    name: `undo: ${options.name}`,
    tags: ["conversation", "multi-turn", "revert", ...options.tags],
    source: "synthetic",
    document: notes,
    prompt: options.change,
    followUps: [{ prompt: options.undo }],
    check({ before, after, requests }) {
      const checks = new Checks();
      checks.preserve(before, after, options.target);
      checks.require(
        requests.length === 2 && requests.every((request) => request.changed),
        `each of the two requests changed the document (changed: ${requests.map((request) => request.changed).join(", ")})`,
      );
      const want = JSON.stringify(withoutIds(load(notes)));
      const got = JSON.stringify(withoutIds(after));
      checks.require(
        want === got,
        want === got
          ? "the document is the document of the start again"
          : `the document is different from the document of the start\n  expected: ${want}\n  actual:   ${got}`,
      );
      return checks.result();
    },
  };
}

export const conversationScenarios: Scenario[] = [
  undoCase({
    name: "a heading gets a different level, then its first level again",
    tags: ["heading", "props"],
    change: 'Change the heading "Goals" to a level 3 heading.',
    undo: "Undo that change.",
    target: ["goals"],
  }),
  undoCase({
    name: "a bullet list becomes a numbered list, then a bullet list again",
    tags: ["list", "type"],
    change: "Change the list of goals to a numbered list.",
    undo: "Undo that change.",
    target: ["g1", "g2", "g3"],
  }),
  undoCase({
    name: "a section with formatting is removed, then put back",
    tags: ["delete", "formatting"],
    change: 'Remove the section "Risks": its heading and its two paragraphs.',
    undo: "Put that section back as it was.",
    target: ["risks", "risk1", "risk2"],
  }),
  undoCase({
    name: "a paragraph moves to the end, then back to its place",
    tags: ["move"],
    change: "Move the paragraph below the title to the end of the document.",
    undo: "Move it back to where it was.",
    target: ["intro"],
  }),
  undoCase({
    name: "a table row is removed, then put back",
    tags: ["table"],
    change: "Remove the row of the task Docs from the table.",
    undo: "Put that row back where it was.",
    target: ["owners"],
  }),
  {
    name: "conversation: ten requests on one plan, with a question, an undo and a table",
    tags: [
      "conversation",
      "multi-turn",
      "history",
      "question",
      "revert",
      "table",
      "move",
    ],
    source: "synthetic",
    document: plan,
    prompt: "Correct the spelling error in the first paragraph.",
    followUps: [
      { prompt: 'Change the heading "Goals" to a level 3 heading.' },
      {
        prompt:
          'Add the item "Ship the beta" at the end of the list below that heading.',
      },
      { prompt: "Move that item to the first place of the list." },
      {
        prompt:
          "Which item is the last item of the list now? Answer with the text of the item only.",
      },
      {
        prompt:
          'Replace the word "beta" with "preview" in the complete document, also in the title. Keep the capital letter of "Beta".',
      },
      { prompt: 'Undo the change to the level of the heading "Goals".' },
      {
        prompt:
          "Add a table directly after the list. Its first row is a header row with the cells Task and Owner. Its second row has the cells Docs and Ana.",
      },
      { prompt: "Add a row to that table with the cells Tests and Ben." },
      {
        prompt:
          'Remove the paragraph below the heading "Risks". Keep the heading.',
      },
    ],
    check({ before, after, requests }) {
      const checks = new Checks();
      const expected = load(planAfter);
      checks.preserve(before, after, changedIds(before, expected));
      const kept = ["title", "intro", "goals", "g1", "g2", "risks", "end"];
      checks.require(
        kept.every((id) => after.some((block) => block.id === id)),
        "each block that stays keeps its ID",
      );
      const want = JSON.stringify(withoutIds(expected));
      const got = JSON.stringify(withoutIds(after));
      checks.require(
        want === got,
        want === got
          ? "the document after the ten requests is the expected document"
          : `the document is different from the expected document\n  expected: ${want}\n  actual:   ${got}`,
      );
      checks.require(
        requests[4]?.changed === false &&
          /write the docs for the beta/i.test(requests[4]?.answer ?? ""),
        `request 5: the answer is the last item, without a change of the document (got "${requests[4]?.answer}")`,
      );
      checks.require(
        requests.length === 10,
        `each of the ten requests ran (got ${requests.length})`,
      );
      return checks.result();
    },
  },
];
