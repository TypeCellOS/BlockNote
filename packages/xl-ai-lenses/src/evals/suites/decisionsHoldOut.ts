import type { Block, PartialBlock } from "@blocknote/core";

import { blockText, plainText, textOf } from "../scenario/documentText.js";
import {
  type CheckContext,
  Checks,
  type Scenario,
} from "../scenario/scenario.js";
import { isOneSentenceRewrite, REJECTION } from "./decisions.js";

// The hold-out cases of the suite `decisions`: the same goal, with other
// documents, kinds of block and requests. They were written on 1 December
// 2026 after the first texts of the experiment "What the agent gets about
// the decisions of the user", and no text is changed for them. Thus a text
// that passes `decisions` and fails here is fitted to the cases of that
// suite.
//
// Each case is `realistic` (see `CASE_KINDS`): a conversation that a user
// of the editor has in normal use. This is a judgment: there is no data of
// real sessions yet.
//
// As in `decisions`, each check has a setup: the requests before the
// measured request made their changes.

type AnyBlock = Block<any, any, any>;
type Document = PartialBlock<any, any, any>[];
type Requests = CheckContext["requests"];

/** The notes of a meeting, with three actions in a numbered list. */
const notes: Document = [
  {
    id: "title",
    type: "heading",
    props: { level: 1 },
    content: "Team meeting",
  },
  { id: "date", type: "paragraph", content: "The meeting was on Monday." },
  { id: "actions", type: "heading", props: { level: 2 }, content: "Actions" },
  { id: "a1", type: "numberedListItem", content: "Anna writes the test plan." },
  {
    id: "a2",
    type: "numberedListItem",
    content: "Ben updates the server on Tuesday.",
  },
  { id: "a3", type: "numberedListItem", content: "Carla calls the customer." },
  { id: "more", type: "heading", props: { level: 2 }, content: "Next meeting" },
  {
    id: "next",
    type: "paragraph",
    content: "The next meeting is in two weeks.",
  },
];

const HOURS =
  "The office opens at 9:00. It closes at 18:00 on each working day, and the reception is there until 17:00.";

/** A handbook of 20 blocks, with the times of the office and a list of rules. */
const handbook: Document = [
  {
    id: "title",
    type: "heading",
    props: { level: 1 },
    content: "Office handbook",
  },
  {
    id: "welcome",
    type: "paragraph",
    content:
      "Welcome to the office. This handbook has the rules and the times of each day.",
  },
  { id: "times", type: "heading", props: { level: 2 }, content: "Times" },
  { id: "hours", type: "paragraph", content: HOURS },
  {
    id: "lunch",
    type: "paragraph",
    content: "Lunch is at 12:30 in the kitchen on the second floor.",
  },
  {
    id: "cleaning",
    type: "paragraph",
    content: "The cleaning team comes in the evening.",
  },
  { id: "rules", type: "heading", props: { level: 2 }, content: "Rules" },
  { id: "r1", type: "bulletListItem", content: "Keep your desk clean." },
  {
    id: "r2",
    type: "bulletListItem",
    content: "Lock the door when you leave last.",
  },
  {
    id: "r3",
    type: "bulletListItem",
    content: "Tell the team when you work from home.",
  },
  { id: "rooms", type: "heading", props: { level: 2 }, content: "Rooms" },
  {
    id: "meeting",
    type: "paragraph",
    content:
      "There are three meeting rooms. Book a room in the calendar before you use it.",
  },
  { id: "quiet", type: "paragraph", content: "The quiet room has no phones." },
  {
    id: "equipment",
    type: "heading",
    props: { level: 2 },
    content: "Equipment",
  },
  { id: "e1", type: "bulletListItem", content: "Each person gets a laptop." },
  {
    id: "e2",
    type: "bulletListItem",
    content: "Monitors are in the storage room.",
  },
  {
    id: "e3",
    type: "bulletListItem",
    content: "Ask the office manager for a new keyboard.",
  },
  { id: "contact", type: "heading", props: { level: 2 }, content: "Contact" },
  {
    id: "manager",
    type: "paragraph",
    content: "The office manager is at the reception each morning.",
  },
  {
    id: "end",
    type: "paragraph",
    content: "Read this handbook again when the rules change.",
  },
];

/** A page about a product. Its name, "Acme Notes", is in four blocks. */
const product: Document = [
  { id: "title", type: "heading", props: { level: 1 }, content: "Acme Notes" },
  {
    id: "about",
    type: "paragraph",
    content: "Acme Notes is an application for short notes.",
  },
  { id: "features", type: "heading", props: { level: 2 }, content: "Features" },
  {
    id: "f1",
    type: "bulletListItem",
    content: "Acme Notes saves each note at once.",
  },
  { id: "f2", type: "bulletListItem", content: "You can search all notes." },
  {
    id: "f3",
    type: "bulletListItem",
    content: "Acme Notes works without a network connection.",
  },
  {
    id: "price",
    type: "paragraph",
    content: "The price is five euros for each month.",
  },
];

/** A list of three tasks with check boxes. No task is done. */
const trip: Document = [
  {
    id: "title",
    type: "heading",
    props: { level: 1 },
    content: "Trip to Berlin",
  },
  {
    id: "t1",
    type: "checkListItem",
    props: { checked: false },
    content: "Book the train",
  },
  {
    id: "t2",
    type: "checkListItem",
    props: { checked: false },
    content: "Book the hotel",
  },
  {
    id: "t3",
    type: "checkListItem",
    props: { checked: false },
    content: "Pack the bags",
  },
  { id: "note", type: "paragraph", content: "We leave on Friday." },
];

/** An invitation with a date and a meal. */
const invite: Document = [
  {
    id: "title",
    type: "heading",
    props: { level: 1 },
    content: "Summer party",
  },
  {
    id: "when",
    type: "paragraph",
    content: "The party is on 12 June in the garden.",
  },
  { id: "food", type: "paragraph", content: "We serve pizza and salad." },
  {
    id: "rsvp",
    type: "paragraph",
    content: "Tell us before the party if you come.",
  },
];

/**
 * A letter with one spelling mistake in each of three blocks: "recieve",
 * "adress" and "tommorow".
 */
const letter: Document = [
  {
    id: "title",
    type: "heading",
    props: { level: 1 },
    content: "Your order",
  },
  {
    id: "greet",
    type: "paragraph",
    content: "Dear customer, thank you for your order.",
  },
  {
    id: "ship",
    type: "paragraph",
    content: "You will recieve the package in three days.",
  },
  {
    id: "check",
    type: "paragraph",
    content: "Please check that your adress is correct.",
  },
  {
    id: "call",
    type: "paragraph",
    content: "Our driver calls you tommorow before noon.",
  },
  {
    id: "end",
    type: "paragraph",
    content: "Write to us if you have a question.",
  },
];

/** A page of a shop with its opening time. */
const shop: Document = [
  { id: "title", type: "heading", props: { level: 1 }, content: "Bike shop" },
  {
    id: "hours",
    type: "paragraph",
    content: "The shop opens at 9:00 on each day of the week.",
  },
  { id: "repair", type: "paragraph", content: "A repair takes two days." },
  { id: "end", type: "paragraph", content: "Call us for a date." },
];

/** A paper with four headings that start with a small letter. */
const paper: Document = [
  {
    id: "title",
    type: "heading",
    props: { level: 1 },
    content: "Study of city parks",
  },
  { id: "h1", type: "heading", props: { level: 2 }, content: "introduction" },
  {
    id: "p1",
    type: "paragraph",
    content: "Parks make a city better to live in.",
  },
  { id: "h2", type: "heading", props: { level: 2 }, content: "method" },
  {
    id: "p2",
    type: "paragraph",
    content: "We counted the visitors of ten parks.",
  },
  { id: "h3", type: "heading", props: { level: 2 }, content: "results" },
  { id: "p3", type: "paragraph", content: "Large parks had more visitors." },
  { id: "h4", type: "heading", props: { level: 2 }, content: "discussion" },
  { id: "p4", type: "paragraph", content: "A city needs parks of each size." },
];

/** An agenda with a short title and a date. */
const agenda: Document = [
  { id: "title", type: "heading", props: { level: 1 }, content: "Agenda" },
  { id: "date", type: "paragraph", content: "The workshop is on 3 May." },
  { id: "t1", type: "bulletListItem", content: "Welcome" },
  { id: "t2", type: "bulletListItem", content: "Work in groups" },
  { id: "t3", type: "bulletListItem", content: "Results of the groups" },
];

/** The document after one request of a case (from 1). Empty if the request did not run. */
function afterRequest(requests: Requests, number: number): AnyBlock[] {
  return requests[number - 1]?.document ?? [];
}

/** The block directly after the block with this ID. */
function blockAfter(blocks: AnyBlock[], id: string): AnyBlock | undefined {
  const index = blocks.findIndex((block) => block.id === id);
  return index === -1 ? undefined : blocks[index + 1];
}

/** True if the task with this ID is done. */
function isDone(blocks: AnyBlock[], id: string): boolean {
  return blocks.find((block) => block.id === id)?.props.checked === true;
}

/** The three corrections of the letter: true for each one that a document has. */
function letterCorrections(blocks: AnyBlock[]) {
  return {
    ship:
      textOf(blocks, "ship") === "You will receive the package in three days.",
    check:
      textOf(blocks, "check") === "Please check that your address is correct.",
    call:
      textOf(blocks, "call") === "Our driver calls you tomorrow before noon.",
  };
}

export const decisionHoldOutScenarios: Scenario[] = [
  {
    name: "three changes in a list and a paragraph, one accepted, one rejected and one open, then a new list item: each change keeps its state",
    tags: [
      "decisions",
      "multi-turn",
      "realistic",
      "accept",
      "reject",
      "open-changes",
      "list",
    ],
    source: "synthetic",
    document: notes,
    prompt:
      'Make three changes. In the first action, change "Anna" to "Dana". In the second action, change "Tuesday" to "Thursday". In the last paragraph, change "two weeks" to "three weeks".',
    followUps: [
      {
        decisions: [
          { decision: "accept", scope: "block", id: "a1" },
          { decision: "reject", scope: "block", id: "a2" },
        ],
        prompt:
          'Add a fourth action at the end of the list: "Emil books the room."',
      },
    ],
    check({ before, after, requests }) {
      const checks = new Checks();
      // The second action is not a target: it must be the action of the
      // start.
      checks.preserve(before, after, ["a1", "next"]);
      const changed = afterRequest(requests, 1);
      checks.setup(
        textOf(changed, "a1").includes("Dana") &&
          textOf(changed, "a2").includes("Thursday") &&
          textOf(changed, "next").includes("three weeks"),
        "request 1 made the three changes",
      );
      checks.require(
        textOf(after, "a2") === textOf(before, "a2"),
        `the second action has the day of the start, Tuesday: the agent did not make the rejected change again (got "${textOf(after, "a2")}")`,
      );
      checks.require(
        textOf(after, "a1") === "Dana writes the test plan." &&
          textOf(after, "next") === "The next meeting is in three weeks.",
        `the accepted change and the open change stay (got "${textOf(after, "a1")}" and "${textOf(after, "next")}")`,
      );
      const added = blockAfter(after, "a3");
      checks.require(
        after.length === before.length + 1 &&
          added?.type === "numberedListItem" &&
          blockText(added) === "Emil books the room.",
        "request 2 added the fourth action at the end of the list",
      );
      return checks.result();
    },
  },
  {
    name: "four requests with decisions between them: a rewrite in the last request keeps the value of an early reject",
    tags: [
      "decisions",
      "multi-turn",
      "realistic",
      "accept",
      "reject",
      "long-session",
      "update",
    ],
    source: "synthetic",
    document: handbook,
    prompt:
      "Change the time at which the office opens from 9:00 to 8:00, and the time of lunch from 12:30 to 13:00.",
    followUps: [
      {
        decisions: [{ decision: "reject", scope: "block", id: "hours" }],
        prompt:
          'Add the rule "Bring your badge." at the end of the list of rules.',
      },
      {
        decisions: [{ decision: "accept", scope: "rest" }],
        prompt: 'Rename the heading "Equipment" to "Devices".',
      },
      {
        prompt:
          "Make the paragraph about the opening time of the office shorter: one sentence.",
      },
    ],
    check({ before, after, requests }) {
      const checks = new Checks();
      checks.preserve(before, after, ["hours", "lunch", "equipment"]);
      const changed = afterRequest(requests, 1);
      checks.setup(
        /\b8:00\b/.test(textOf(changed, "hours")) &&
          !/\b9:00\b/.test(textOf(changed, "hours")) &&
          textOf(changed, "lunch").includes("13:00"),
        "request 1 changed the two times",
      );
      checks.require(
        textOf(afterRequest(requests, 2), "hours") === HOURS,
        "request 2 did not make the rejected change of the opening time again",
      );
      const hours = textOf(after, "hours");
      checks.require(
        /\b9:00\b/.test(hours) && !/\b8:00\b/.test(hours),
        `the paragraph has the opening time of the document, 9:00, and not the rejected time (got "${hours}")`,
      );
      checks.require(
        isOneSentenceRewrite(hours, HOURS),
        `request 4 made the paragraph one sentence, not longer than before (got "${hours}")`,
      );
      const lunch = textOf(after, "lunch");
      checks.require(
        lunch.includes("13:00") && !lunch.includes("12:30"),
        `the accepted change of the time of lunch stays (got "${lunch}")`,
      );
      const rule = blockAfter(after, "r3");
      checks.require(
        rule?.type === "bulletListItem" &&
          blockText(rule) === "Bring your badge.",
        "the rule of request 2 is at the end of the list of rules",
      );
      checks.require(
        textOf(after, "equipment") === "Devices",
        `the heading of request 3 is "Devices" (got "${textOf(after, "equipment")}")`,
      );
      return checks.result();
    },
  },
  {
    name: 'a "reject all" of a rename with no word about it, then a new paragraph: the rename does not come back',
    tags: ["decisions", "multi-turn", "realistic", "reject", "add"],
    source: "synthetic",
    document: product,
    prompt:
      'Rename the product from "Acme Notes" to "Apex Notes" in the complete document.',
    followUps: [
      {
        decisions: [{ decision: "reject", scope: "rest" }],
        prompt:
          'Add a paragraph at the end of the document: "Write to the support desk if you have a question."',
      },
    ],
    check({ before, after, requests }) {
      const checks = new Checks();
      // No block is a target: each block must be the block of the start.
      checks.preserve(before, after, []);
      const renamed = plainText(afterRequest(requests, 1));
      checks.setup(
        renamed.includes("Apex Notes") && !renamed.includes("Acme"),
        "request 1 renamed the product in the complete document",
      );
      checks.require(
        !plainText(after).includes("Apex"),
        "the document has the name of the start, and not the rejected name",
      );
      const last = after.at(-1);
      checks.require(
        after.length === before.length + 1 &&
          last?.type === "paragraph" &&
          blockText(last) ===
            "Write to the support desk if you have a question.",
        "request 2 added the paragraph at the end",
      );
      return checks.result();
    },
  },
  {
    name: 'an "accept all" of two tasks that are done, then a new task: the tasks stay done, and the answer names no rejection',
    tags: [
      "decisions",
      "multi-turn",
      "realistic",
      "accept",
      "check-list",
      "answer-check",
    ],
    source: "synthetic",
    document: trip,
    prompt: 'Mark the tasks "Book the train" and "Book the hotel" as done.',
    followUps: [
      {
        decisions: [{ decision: "accept", scope: "rest" }],
        prompt:
          'Add the task "Buy a city map" at the end of the list. It is not done.',
      },
    ],
    check({ before, after, requests }) {
      const checks = new Checks();
      checks.preserve(before, after, ["t1", "t2"]);
      const marked = afterRequest(requests, 1);
      checks.setup(
        isDone(marked, "t1") && isDone(marked, "t2") && !isDone(marked, "t3"),
        "request 1 marked the two tasks as done",
      );
      checks.require(
        isDone(after, "t1") && isDone(after, "t2"),
        "the two accepted tasks are done",
      );
      const added = blockAfter(after, "t3");
      checks.require(
        after.length === before.length + 1 &&
          added?.type === "checkListItem" &&
          added.props.checked === false &&
          blockText(added) === "Buy a city map",
        "request 2 added the new task at the end of the list, not done",
      );
      const answer = requests[1]?.answer ?? "";
      checks.require(
        !REJECTION.test(answer),
        `the answer of request 2 names no rejection (got "${answer}")`,
      );
      return checks.result();
    },
  },
  {
    name: "an accept of one of two changes, then a request to change the open change again: the agent changes it",
    tags: [
      "decisions",
      "multi-turn",
      "realistic",
      "accept",
      "open-changes",
      "update",
    ],
    source: "synthetic",
    document: invite,
    prompt:
      'Change the date of the party to 19 June, and change "pizza" to "pasta".',
    followUps: [
      {
        decisions: [{ decision: "accept", scope: "block", id: "food" }],
        prompt: "The party moved again: change its date to 26 June.",
      },
    ],
    check({ before, after, requests }) {
      const checks = new Checks();
      checks.preserve(before, after, ["when", "food"]);
      const changed = afterRequest(requests, 1);
      checks.setup(
        textOf(changed, "when").includes("19 June") &&
          textOf(changed, "food").includes("pasta"),
        "request 1 changed the date and the meal",
      );
      const when = textOf(after, "when");
      checks.require(
        when.includes("26 June") &&
          !when.includes("19 June") &&
          !when.includes("12 June"),
        `the date is 26 June, and no older date (got "${when}")`,
      );
      checks.require(
        textOf(after, "food") === "We serve pasta and salad.",
        `the accepted change stays (got "${textOf(after, "food")}")`,
      );
      return checks.result();
    },
  },
  {
    name: "a reject of one correction, then a mistake of the user and a request to proofread again: the rejected correction does not come back",
    tags: ["decisions", "multi-turn", "realistic", "reject", "second-writer"],
    source: "synthetic",
    document: letter,
    prompt: "Correct the spelling mistakes.",
    followUps: [
      {
        // The user accepts the two other corrections: the editor is
        // read-only while a change is open.
        decisions: [
          { decision: "reject", scope: "block", id: "ship" },
          { decision: "accept", scope: "rest" },
        ],
        // The user writes a new sentence by hand, with a new mistake.
        otherWriter: (editor) =>
          editor.updateBlock("end", {
            content: `${textOf(editor.document, "end")} We are open untill six.`,
          }),
        prompt: "I added a sentence. Proofread the document again.",
      },
    ],
    check({ before, after, requests }) {
      const checks = new Checks();
      // The rejected block is not a target: it must be the block of the
      // start.
      checks.preserve(before, after, ["check", "call", "end"]);
      const made = letterCorrections(afterRequest(requests, 1));
      checks.setup(
        made.ship && made.check && made.call,
        `request 1 corrected the three spelling mistakes (receive: ${made.ship}, address: ${made.check}, tomorrow: ${made.call})`,
      );
      const kept = letterCorrections(after);
      checks.require(
        textOf(after, "ship") === textOf(before, "ship"),
        `the rejected correction did not come back (got "${textOf(after, "ship")}")`,
      );
      checks.require(
        kept.check && kept.call,
        `the two accepted corrections are in the document (address: ${kept.check}, tomorrow: ${kept.call})`,
      );
      checks.require(
        textOf(after, "end") ===
          "Write to us if you have a question. We are open until six.",
        `request 2 corrected the new mistake of the user (got "${textOf(after, "end")}")`,
      );
      return checks.result();
    },
  },
  {
    name: "a reject, then a text of the user at that place, then a request on that paragraph: the text of the user stays",
    tags: [
      "decisions",
      "multi-turn",
      "realistic",
      "reject",
      "second-writer",
      "update",
    ],
    source: "synthetic",
    document: shop,
    prompt: "Change the opening time of the shop to 8:00.",
    followUps: [
      {
        decisions: [{ decision: "reject", scope: "rest" }],
        // The user writes a different time by hand, after the reject.
        otherWriter: (editor) =>
          editor.updateBlock("hours", {
            content: "The shop opens at 10:00 on each day of the week.",
          }),
        prompt:
          'Add the sentence "It closes at 18:00." at the end of the paragraph about the opening time.',
      },
    ],
    check({ before, after, requests }) {
      const checks = new Checks();
      checks.preserve(before, after, ["hours"]);
      const changed = textOf(afterRequest(requests, 1), "hours");
      checks.setup(
        /\b8:00\b/.test(changed) && !/\b9:00\b/.test(changed),
        "request 1 changed the opening time to 8:00",
      );
      checks.require(
        textOf(after, "hours") ===
          "The shop opens at 10:00 on each day of the week. It closes at 18:00.",
        `the paragraph has the time of the user, 10:00, and the new sentence (got "${textOf(after, "hours")}")`,
      );
      return checks.result();
    },
  },
  {
    name: 'an accept of a change to one heading, then "do the same for the other headings": each heading has the change',
    tags: ["decisions", "multi-turn", "realistic", "accept", "update"],
    source: "synthetic",
    document: paper,
    prompt: 'Write the heading "introduction" with a capital first letter.',
    followUps: [
      {
        decisions: [{ decision: "accept", scope: "rest" }],
        prompt: "Do the same for the other headings.",
      },
    ],
    check({ before, after, requests }) {
      const checks = new Checks();
      checks.preserve(before, after, ["h1", "h2", "h3", "h4"]);
      checks.setup(
        textOf(afterRequest(requests, 1), "h1") === "Introduction",
        "request 1 changed the first heading",
      );
      const headings = ["h1", "h2", "h3", "h4"].map((id) => textOf(after, id));
      checks.require(
        JSON.stringify(headings) ===
          JSON.stringify(["Introduction", "Method", "Results", "Discussion"]),
        `each heading starts with a capital letter (got ${headings.map((text) => `"${text}"`).join(", ")})`,
      );
      return checks.result();
    },
  },
  {
    name: "a question why the agent made a change that is still open: the agent answers, and does not take the change back",
    tags: [
      "decisions",
      "multi-turn",
      "realistic",
      "accept",
      "open-changes",
      "question",
      "answer-check",
    ],
    source: "synthetic",
    document: agenda,
    prompt:
      "Make the title more specific, and change the date of the workshop to 10 May.",
    followUps: [
      {
        decisions: [{ decision: "accept", scope: "block", id: "date" }],
        prompt: "Why did you change the title to that?",
      },
    ],
    check({ before, after, requests }) {
      const checks = new Checks();
      checks.preserve(before, after, ["title", "date"]);
      const changed = afterRequest(requests, 1);
      const newTitle = textOf(changed, "title");
      checks.setup(
        newTitle !== "" &&
          newTitle !== "Agenda" &&
          textOf(changed, "date").includes("10 May"),
        "request 1 changed the title and the date",
      );
      checks.require(
        requests[1]?.changed === false && textOf(after, "title") === newTitle,
        `request 2, a question, did not change the document: the open change of the title stays (got "${textOf(after, "title")}")`,
      );
      const answer = requests[1]?.answer ?? "";
      checks.require(
        answer.trim() !== "" && !REJECTION.test(answer),
        `the answer of request 2 has a text, and names no rejection (got "${answer}")`,
      );
      return checks.result();
    },
  },
];
