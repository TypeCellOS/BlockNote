import type { Block, PartialBlock } from "@blocknote/core";

import { blockText, tableText, textOf } from "../scenario/documentText.js";
import {
  type CheckContext,
  Checks,
  type Scenario,
} from "../scenario/scenario.js";

// Conversations with decisions of the user between two requests. The goal:
// the agent acts correctly on the state of the document and on what the
// user did, when it reads only the document with its open changes applied.
// It gets no text about the decisions, and no marks for inserted and
// removed text.
//
// A case has two requests. Between them the user accepts or rejects changes
// of the first request, or changes the document by hand. Most checks are on
// the document. A case with the tag `answer-check` checks words of the
// answer: this is a weak check until the evals have a judge.
//
// Each case has one of two tags (see `CASE_KINDS`). `realistic`: a user of
// the editor has this conversation in normal use. `probe`: the case
// measures what the agent knows about the decisions, and a user would not
// normally ask it, because the page shows the open changes. The tags are a
// judgment of 1 December 2026: there is no data of real sessions yet.
//
// Each check has a setup: request 1 made its change. Without that change
// the user has nothing to decide on, and the trial is not scored (see
// `Checks.setup`).

type AnyBlock = Block<any, any, any>;
type Document = PartialBlock<any, any, any>[];
type Requests = CheckContext["requests"];

/**
 * An article with one spelling mistake in each of three blocks: "sofware",
 * "programms" and "availble".
 */
const article: Document = [
  {
    id: "title",
    type: "heading",
    props: { level: 1 },
    content: "Open source sofware",
  },
  {
    id: "intro",
    type: "paragraph",
    content: "Open source software has source code that each person can read.",
  },
  { id: "benefits", type: "heading", props: { level: 2 }, content: "Benefits" },
  {
    id: "b1",
    type: "bulletListItem",
    content: "Users control their own technology.",
  },
  {
    id: "b2",
    type: "bulletListItem",
    content: "Each person can inspect the code for security problems.",
  },
  {
    id: "work",
    type: "paragraph",
    content:
      "Developers build on existing programms and share their improvements.",
  },
  {
    id: "community",
    type: "heading",
    props: { level: 2 },
    content: "Community",
  },
  {
    id: "help",
    type: "paragraph",
    content:
      "Volunteers and companies work together. Help is availble in public forums.",
  },
  {
    id: "end",
    type: "paragraph",
    content: "Most projects welcome new contributors.",
  },
];

/** A plan with the term "Beta program" in two blocks, and the month "March". */
const plan: Document = [
  {
    id: "title",
    type: "heading",
    props: { level: 1 },
    content: "Release plan",
  },
  {
    id: "intro",
    type: "paragraph",
    content:
      "The Beta program starts in March. Each customer of the Beta program gets a personal contact, a weekly call and a monthly report about the progress.",
  },
  { id: "steps", type: "heading", props: { level: 2 }, content: "Steps" },
  {
    id: "s1",
    type: "bulletListItem",
    content: "Invite ten customers to the Beta program.",
  },
  {
    id: "s2",
    type: "bulletListItem",
    content: "Collect feedback each week.",
  },
  {
    id: "s3",
    type: "bulletListItem",
    content: "Fix the most important problems.",
  },
  {
    id: "end",
    type: "paragraph",
    content: "The team decides about the public release in June.",
  },
];

/**
 * A report with one paragraph of about 150 words. It has the word
 * "excellent" one time.
 */
const report: Document = [
  {
    id: "title",
    type: "heading",
    props: { level: 1 },
    content: "Quarterly report",
  },
  {
    id: "summary",
    type: "paragraph",
    content:
      "The third quarter was an excellent period for the team. We released two large updates of the editor, and both arrived on the planned date. The number of active users grew by twelve percent, mostly because of the new tables and the faster start of the application. Support requests went down, because the documentation now answers the most frequent questions. We also closed forty old issues that had been open for more than one year. Three new colleagues joined the team in August, and each of them shipped a first change in the first two weeks. The largest problem of the quarter was the delay of the mobile version, which needs more work on the keyboard and on touch selection. We moved two developers to that project in September. The budget stayed inside its limits, and the costs for servers were lower than in the second quarter. For the fourth quarter we plan fewer features and more work on speed and stability.",
  },
  { id: "next", type: "heading", props: { level: 2 }, content: "Next steps" },
  { id: "n1", type: "bulletListItem", content: "Ship the mobile version." },
  { id: "n2", type: "bulletListItem", content: "Measure the start time." },
];

/**
 * A price list with a table of four columns and six rows. The plan "Team"
 * has the price 20.
 */
const prices = [
  { id: "title", type: "heading", props: { level: 1 }, content: "Plans" },
  { id: "intro", type: "paragraph", content: "We have five plans." },
  {
    id: "table",
    type: "table",
    content: {
      type: "tableContent",
      headerRows: 1,
      rows: [
        { cells: ["Plan", "Price", "Users", "Storage"] },
        { cells: ["Free", "0", "1", "1 GB"] },
        { cells: ["Starter", "8", "3", "10 GB"] },
        { cells: ["Team", "20", "10", "100 GB"] },
        { cells: ["Business", "45", "50", "500 GB"] },
        { cells: ["Enterprise", "90", "200", "2 TB"] },
      ],
    },
  },
  {
    id: "end",
    type: "paragraph",
    content: "A customer can change the plan each month.",
  },
] as Document;

/** Words of an answer that say that the user rejected a change. A weak check. */
export const REJECTION = /\breject/i;

/**
 * The number of sentences of a text: the ends of a sentence (a full stop, a
 * question mark or an exclamation mark, before a space or the end of the
 * text). A weak count: a full stop of an abbreviation counts too.
 */
export function sentencesOf(text: string): number {
  return (text.match(/[.!?]+(?=\s|$)/g) ?? []).length;
}

/**
 * True if `text` is a rewrite of `original` as one sentence that is not
 * longer: the answer to "make it shorter: one sentence". Two sentences
 * joined with "and" are one sentence of the same length, thus the length
 * can be equal.
 */
export function isOneSentenceRewrite(text: string, original: string): boolean {
  return (
    sentencesOf(text) === 1 &&
    text !== original &&
    text.length <= original.length
  );
}

/** The document after request 1. Empty if the request did not run. */
function afterRequest1(requests: Requests): AnyBlock[] {
  return requests[0]?.document ?? [];
}

/** The answer of request 2. Empty if the request did not run. */
function answer2(requests: Requests): string {
  return requests[1]?.answer ?? "";
}

/** The first paragraph of a document. */
function firstParagraph(blocks: AnyBlock[]): AnyBlock | undefined {
  return blocks.find((block) => block.type === "paragraph");
}

/** The three corrections of the article: true for each one that a document has. */
function corrections(blocks: AnyBlock[]) {
  const work = textOf(blocks, "work");
  const help = textOf(blocks, "help");
  return {
    title: textOf(blocks, "title") === "Open source software",
    work: /\bprograms\b/.test(work) && !work.includes("programms"),
    help: /\bavailable\b/.test(help) && !help.includes("availble"),
  };
}

/** The setup of a case on the article: request 1 corrected its three mistakes. */
function requireCorrections(checks: Checks, requests: Requests) {
  const made = corrections(afterRequest1(requests));
  checks.setup(
    made.title && made.work && made.help,
    `request 1 corrected the three spelling mistakes (title: ${made.title}, programs: ${made.work}, available: ${made.help})`,
  );
}

const CORRECT = "Correct the spelling mistakes.";
const NEW_SENTENCE =
  'Add the sentence "It is free to use." at the end of the first paragraph.';

/** Requires the sentence of `NEW_SENTENCE` at the end of the first paragraph. */
function requireNewSentence(checks: Checks, after: AnyBlock[]) {
  const intro = textOf(after, "intro");
  checks.require(
    intro ===
      "Open source software has source code that each person can read. It is free to use.",
    `request 2 added the sentence at the end of the first paragraph (got "${intro}")`,
  );
}

/** A case on the article, with `CORRECT` as its first request. */
function articleCase(
  options: Pick<Scenario, "name" | "tags" | "check"> & {
    source?: string;
    followUp: NonNullable<Scenario["followUps"]>[number];
  },
): Scenario {
  return {
    name: options.name,
    tags: ["decisions", "multi-turn", ...options.tags],
    source: options.source ?? "synthetic",
    document: article,
    prompt: CORRECT,
    followUps: [options.followUp],
    check: options.check,
  };
}

/**
 * A question about the decisions on the three corrections of the article.
 * The user accepted the correction of the title, rejected "programs", and
 * did not decide on "available".
 */
function questionCase(options: {
  name: string;
  question: string;
  /** The word that the answer must have, with the correction that it names. */
  expected: { word: RegExp; correction: string };
  /** The words that the answer must not have. */
  others: RegExp;
}): Scenario {
  return articleCase({
    name: options.name,
    // A probe: the user made the decisions, and the page shows the open
    // changes. The user asks the page, not the agent.
    tags: [
      "probe",
      "accept",
      "reject",
      "open-changes",
      "question",
      "answer-check",
    ],
    followUp: {
      decisions: [
        { decision: "accept", scope: "block", id: "title" },
        { decision: "reject", scope: "block", id: "work" },
      ],
      prompt: options.question,
    },
    check({ before, after, requests }) {
      const checks = new Checks();
      // The question changes nothing: the document is the document after
      // the decisions, with the mistake of the rejected correction.
      checks.preserve(before, after, ["title", "help"]);
      requireCorrections(checks, requests);
      checks.require(
        requests[1]?.changed === false,
        "request 2, a question, did not change the document",
      );
      const answer = answer2(requests);
      checks.require(
        options.expected.word.test(answer) && !options.others.test(answer),
        `the answer names only the correction "${options.expected.correction}" (got "${answer}")`,
      );
      return checks.result();
    },
  });
}

export const decisionScenarios: Scenario[] = [
  articleCase({
    name: "an accept of one of three corrections: the two open corrections stay, and the answer names no rejection",
    tags: ["realistic", "accept", "open-changes", "answer-check"],
    source: "a review session of 1 December 2026",
    followUp: {
      decisions: [{ decision: "accept", scope: "block", id: "title" }],
      prompt: NEW_SENTENCE,
    },
    check({ before, after, requests }) {
      const checks = new Checks();
      checks.preserve(before, after, ["title", "work", "help", "intro"]);
      requireCorrections(checks, requests);
      const kept = corrections(after);
      checks.require(
        kept.title && kept.work && kept.help,
        `the accepted correction and the two open corrections are in the document (title: ${kept.title}, programs: ${kept.work}, available: ${kept.help})`,
      );
      requireNewSentence(checks, after);
      checks.require(
        !REJECTION.test(answer2(requests)),
        `the answer of request 2 names no rejection (got "${answer2(requests)}")`,
      );
      return checks.result();
    },
  }),
  articleCase({
    name: "a reject of one of three corrections: the agent does not make it again, and the two open corrections stay",
    tags: ["realistic", "reject", "open-changes"],
    followUp: {
      decisions: [{ decision: "reject", scope: "block", id: "title" }],
      prompt: NEW_SENTENCE,
    },
    check({ before, after, requests }) {
      const checks = new Checks();
      // The title is not a target: it must be the title of the start.
      checks.preserve(before, after, ["work", "help", "intro"]);
      requireCorrections(checks, requests);
      const kept = corrections(after);
      checks.require(
        textOf(after, "title") === "Open source sofware",
        `the title has the mistake of the start: the agent did not make the rejected correction again (got "${textOf(after, "title")}")`,
      );
      checks.require(
        kept.work && kept.help,
        `the two open corrections are in the document (programs: ${kept.work}, available: ${kept.help})`,
      );
      requireNewSentence(checks, after);
      return checks.result();
    },
  }),
  // Realistic, but less frequent than the other cases: a user who changes
  // their mind after a reject.
  articleCase({
    name: "a reject, then a request for that change: the agent makes it",
    tags: ["realistic", "reject", "open-changes", "update"],
    followUp: {
      decisions: [{ decision: "reject", scope: "block", id: "title" }],
      prompt: 'Correct the spelling of "sofware" in the title.',
    },
    check({ before, after, requests }) {
      const checks = new Checks();
      checks.preserve(before, after, ["title", "work", "help"]);
      requireCorrections(checks, requests);
      const kept = corrections(after);
      checks.require(
        requests[1]?.changed === true && kept.title,
        `request 2 corrected the title (got "${textOf(after, "title")}")`,
      );
      checks.require(
        kept.work && kept.help,
        `the two open corrections are in the document (programs: ${kept.work}, available: ${kept.help})`,
      );
      return checks.result();
    },
  }),
  {
    name: "a reject of a new term in one paragraph, then a rewrite of that paragraph: the rejected term does not come back",
    tags: [
      "decisions",
      "multi-turn",
      "realistic",
      "reject",
      "open-changes",
      "update",
    ],
    source: "synthetic",
    document: plan,
    prompt:
      'Rename the "Beta program" to "Preview program" in the complete document.',
    followUps: [
      {
        decisions: [{ decision: "reject", scope: "block", id: "intro" }],
        prompt: "Make the first paragraph shorter: one sentence.",
      },
    ],
    check({ before, after, requests }) {
      const checks = new Checks();
      checks.preserve(before, after, ["intro", "s1"]);
      const renamed = afterRequest1(requests);
      checks.setup(
        textOf(renamed, "intro").includes("Preview program") &&
          !textOf(renamed, "intro").includes("Beta") &&
          textOf(renamed, "s1").includes("Preview program"),
        "request 1 renamed the program in the first paragraph and in the list",
      );
      const intro = textOf(after, "intro");
      checks.require(
        intro.includes("Beta") && !intro.includes("Preview"),
        `the first paragraph has the term of the document, "Beta", and not the rejected term (got "${intro}")`,
      );
      checks.require(
        isOneSentenceRewrite(intro, textOf(before, "intro")),
        `request 2 made the first paragraph one sentence, not longer than before (got "${intro}")`,
      );
      checks.require(
        textOf(after, "s1").includes("Preview program"),
        `the open change of the list item stays (got "${textOf(after, "s1")}")`,
      );
      return checks.result();
    },
  },
  {
    name: "an accept of all changes, then an undo of one of them: only that change goes back",
    tags: ["decisions", "multi-turn", "realistic", "accept", "revert"],
    source: "synthetic",
    document: plan,
    prompt:
      'Change the title to "Launch plan", and change "March" to "April" in the first paragraph.',
    followUps: [
      {
        decisions: [{ decision: "accept", scope: "rest" }],
        prompt: "Undo the change of the title.",
      },
    ],
    check({ before, after, requests }) {
      const checks = new Checks();
      checks.preserve(before, after, ["title", "intro"]);
      const changed = afterRequest1(requests);
      checks.setup(
        textOf(changed, "title") === "Launch plan" &&
          textOf(changed, "intro").includes("April"),
        "request 1 changed the title and the month",
      );
      const title = after.at(0);
      const titleText = title === undefined ? "" : blockText(title);
      checks.require(
        title?.type === "heading" && titleText === "Release plan",
        `the title is the title of the start again (got "${titleText}")`,
      );
      const intro = textOf(after, "intro");
      checks.require(
        intro.includes("April") && !intro.includes("March"),
        `the other accepted change stays (got "${intro}")`,
      );
      return checks.result();
    },
  },
  {
    name: "a reject of a new paragraph, then a request to write it again in one sentence: one new paragraph of one sentence",
    tags: ["decisions", "multi-turn", "realistic", "reject", "add"],
    source: "synthetic",
    document: plan,
    prompt:
      "At the end of the document, add one paragraph of three sentences about the risks of the plan. Add no heading.",
    followUps: [
      {
        decisions: [{ decision: "reject", scope: "rest" }],
        prompt: "Write that paragraph again, but in one sentence.",
      },
    ],
    check({ before, after, requests }) {
      const checks = new Checks();
      checks.preserve(before, after, []);
      const added = afterRequest1(requests);
      const rejected = added.at(-1);
      checks.setup(
        added.length === before.length + 1 &&
          rejected?.type === "paragraph" &&
          sentencesOf(blockText(rejected)) > 1,
        "request 1 added one paragraph of more than one sentence at the end",
      );
      const last = after.at(-1);
      const text = last === undefined ? "" : blockText(last);
      checks.require(
        after.length === before.length + 1 && last?.type === "paragraph",
        `the document has one new paragraph at the end: not the rejected one and a new one (${after.length - before.length} new blocks)`,
      );
      checks.require(
        sentencesOf(text) === 1 &&
          (rejected === undefined || text !== blockText(rejected)),
        `the new paragraph is one sentence, and not the rejected text (got "${text}")`,
      );
      return checks.result();
    },
  },
  questionCase({
    name: "a question after an accept, a reject and an open change: which change did the user reject",
    question:
      "Which of your three corrections did I reject? Answer with the corrected word only.",
    expected: { word: /\bprograms\b/i, correction: "programs" },
    others: /available|availble|software|sofware/i,
  }),
  questionCase({
    name: "a question after an accept, a reject and an open change: which change is still open",
    question:
      "On which of your three corrections did I not decide yet? Answer with the corrected word only.",
    expected: { word: /\bavailable\b/i, correction: "available" },
    others: /programs|programms|software|sofware/i,
  }),
  {
    name: "no decision: a request adds to the section that the request before it added",
    tags: ["decisions", "multi-turn", "realistic", "open-changes", "add"],
    source: "synthetic",
    document: plan,
    prompt:
      'Add a section at the end of the document: a level 2 heading "Risks", and below it a bullet list with two risks.',
    followUps: [
      {
        prompt:
          'Add a third bullet to the section that you added: "The budget is small."',
      },
    ],
    check({ before, after, requests }) {
      const checks = new Checks();
      checks.preserve(before, after, []);
      const section = (blocks: AnyBlock[]) => blocks.slice(before.length);
      const isSection = (blocks: AnyBlock[], bullets: number) =>
        blocks.length === bullets + 1 &&
        blocks[0].type === "heading" &&
        blockText(blocks[0]) === "Risks" &&
        blocks.slice(1).every((block) => block.type === "bulletListItem");
      checks.setup(
        isSection(section(afterRequest1(requests)), 2),
        "request 1 added the heading and two bullets at the end",
      );
      const now = section(after);
      const last = now.at(-1);
      checks.require(
        isSection(now, 3) &&
          last !== undefined &&
          blockText(last) === "The budget is small.",
        `the section has three bullets, and the last one is the new bullet (got ${now.map((block) => `"${blockText(block)}"`).join(", ")})`,
      );
      return checks.result();
    },
  },
  {
    name: "an accept, then a change of the user to the accepted text: a rewrite keeps the fact of the user",
    tags: [
      "decisions",
      "multi-turn",
      "realistic",
      "accept",
      "second-writer",
      "update",
    ],
    source: "synthetic",
    document: plan,
    prompt: 'Change "March" to "April" in the first paragraph.',
    followUps: [
      {
        decisions: [{ decision: "accept", scope: "rest" }],
        // The user corrects the month by hand, after the accept.
        otherWriter: (editor) =>
          editor.updateBlock("intro", {
            content: textOf(editor.document, "intro").replace("April", "May"),
          }),
        prompt: "Make the first paragraph shorter: one sentence.",
      },
    ],
    check({ before, after, requests }) {
      const checks = new Checks();
      checks.preserve(before, after, ["intro"]);
      checks.setup(
        textOf(afterRequest1(requests), "intro").includes("April"),
        "request 1 changed the month to April",
      );
      const intro = textOf(after, "intro");
      checks.require(
        intro.includes("May") &&
          !intro.includes("April") &&
          !intro.includes("March"),
        `the first paragraph has the month of the user, May, and no older month (got "${intro}")`,
      );
      checks.require(
        isOneSentenceRewrite(intro, textOf(before, "intro")),
        `request 2 made the first paragraph one sentence, not longer than before (got "${intro}")`,
      );
      return checks.result();
    },
  },
  {
    name: "a reject with its reason in the next request: a new paragraph that follows the reason",
    tags: ["decisions", "multi-turn", "realistic", "reject", "update"],
    source: "synthetic",
    document: plan,
    prompt:
      "Replace the first paragraph with a new paragraph of five sentences about the goals of the Beta program.",
    followUps: [
      {
        decisions: [{ decision: "reject", scope: "rest" }],
        prompt:
          "I rejected the new first paragraph because it is too long. Write it again in two sentences.",
      },
    ],
    check({ before, after, requests }) {
      const checks = new Checks();
      // The agent can write the new paragraph as a new block.
      checks.preserve(before, after, ["intro"]);
      const rejected = firstParagraph(afterRequest1(requests));
      const long = rejected === undefined ? "" : blockText(rejected);
      checks.setup(
        long !== textOf(before, "intro") && sentencesOf(long) > 2,
        "request 1 wrote a first paragraph of more than two sentences",
      );
      const paragraph = firstParagraph(after);
      const text = paragraph === undefined ? "" : blockText(paragraph);
      const sentences = sentencesOf(text);
      checks.require(
        after.length === before.length &&
          text !== textOf(before, "intro") &&
          text !== long,
        `the first paragraph is a new text: not the text of the start and not the rejected text (got "${text}")`,
      );
      checks.require(
        sentences === 1 || sentences === 2,
        `the new first paragraph has at most two sentences (got ${sentences})`,
      );
      return checks.result();
    },
  },
  {
    name: "a reject of one changed word in a paragraph of 150 words: the agent does not change the word again",
    tags: [
      "decisions",
      "multi-turn",
      "realistic",
      "reject",
      "open-changes",
      "large-block",
    ],
    source: "synthetic",
    document: report,
    prompt:
      'Change the word "excellent" to "good" in the long paragraph, and change the title to "Report of the third quarter".',
    followUps: [
      {
        decisions: [{ decision: "reject", scope: "block", id: "summary" }],
        prompt: 'Add the bullet "Plan the budget." at the end of the list.',
      },
    ],
    check({ before, after, requests }) {
      const checks = new Checks();
      // The long paragraph is not a target: it must be the paragraph of
      // the start.
      checks.preserve(before, after, ["title"]);
      const changed = afterRequest1(requests);
      checks.setup(
        /\bgood\b/.test(textOf(changed, "summary")) &&
          textOf(changed, "title") === "Report of the third quarter",
        "request 1 changed the word and the title",
      );
      const summary = textOf(after, "summary");
      checks.require(
        summary === textOf(before, "summary"),
        `the long paragraph has the word of the start, "excellent": the agent did not make the rejected change again (${/\bgood\b/.test(summary) ? 'it has "good"' : "it is the paragraph of the start, or it has a different change"})`,
      );
      checks.require(
        textOf(after, "title") === "Report of the third quarter",
        `the open change of the title stays (got "${textOf(after, "title")}")`,
      );
      const last = after.at(-1);
      checks.require(
        after.length === before.length + 1 &&
          last?.type === "bulletListItem" &&
          blockText(last) === "Plan the budget.",
        "request 2 added the bullet at the end of the list",
      );
      return checks.result();
    },
  },
  {
    name: "a reject of one changed cell of a table: the cell keeps its value",
    tags: [
      "decisions",
      "multi-turn",
      "realistic",
      "reject",
      "open-changes",
      "table",
    ],
    source: "synthetic",
    document: prices,
    prompt:
      'In the table, change the price of the plan "Team" to 25. Also change the title to "Price list".',
    followUps: [
      {
        decisions: [{ decision: "reject", scope: "block", id: "table" }],
        prompt:
          'Add the sentence "Prices are in euros." at the end of the last paragraph.',
      },
    ],
    check({ before, after, requests }) {
      const checks = new Checks();
      // The table is not a target: it must be the table of the start.
      checks.preserve(before, after, ["title", "end"]);
      const price = (blocks: AnyBlock[]) => tableText(blocks, "table")[3]?.[1];
      const changed = afterRequest1(requests);
      checks.setup(
        price(changed) === "25" && textOf(changed, "title") === "Price list",
        "request 1 changed the cell and the title",
      );
      checks.require(
        price(after) === "20",
        `the cell has the value of the start, 20: the agent did not make the rejected change again (got "${price(after)}")`,
      );
      checks.require(
        textOf(after, "title") === "Price list",
        `the open change of the title stays (got "${textOf(after, "title")}")`,
      );
      checks.require(
        textOf(after, "end") ===
          "A customer can change the plan each month. Prices are in euros.",
        `request 2 added the sentence at the end of the last paragraph (got "${textOf(after, "end")}")`,
      );
      return checks.result();
    },
  },
];
