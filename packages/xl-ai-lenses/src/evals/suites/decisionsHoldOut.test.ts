import type { BlockNoteEditor, PartialBlock } from "@blocknote/core";
import { describe, expect } from "vite-plus/test";

import { kindOf, type Scenario } from "../scenario/scenario.js";
import { checkWithReview } from "../run/testUtil.js";
import {
  addTo,
  checkSteps,
  replaceIn,
  type Step,
} from "../scenario/testUtil.js";
import { decisionHoldOutScenarios } from "./decisionsHoldOut.js";

// The checks of the hold-out cases with decisions, without a run of an
// agent: a test makes the changes of the agent and of the user with the
// editor API.

type AnyEditor = BlockNoteEditor<any, any, any>;

function caseNamed(start: string): Scenario {
  const found = decisionHoldOutScenarios.find(({ name }) =>
    name.startsWith(start),
  );
  if (found === undefined) {
    throw new Error(`No case starts with "${start}"`);
  }
  return found;
}

/** Adds a block after the block with this ID. */
function addAfter(
  editor: AnyEditor,
  id: string,
  block: PartialBlock<any, any, any>,
) {
  editor.insertBlocks([block], id, "after");
}

// The notes: three changes, an accept of the first and a reject of the
// second.

const changeNotes: Step = {
  agent(editor) {
    replaceIn(editor, "a1", "Anna", "Dana");
    replaceIn(editor, "a2", "Tuesday", "Thursday");
    replaceIn(editor, "next", "two weeks", "three weeks");
  },
};
const rejectDay = (editor: AnyEditor) =>
  replaceIn(editor, "a2", "Thursday", "Tuesday");
const addAction = (editor: AnyEditor) =>
  addAfter(editor, "a3", {
    type: "numberedListItem",
    content: "Emil books the room.",
  });

// The handbook: four requests.

const HOURS =
  "The office opens at 9:00. It closes at 18:00 on each working day, and the reception is there until 17:00.";
const changeTimes: Step = {
  agent(editor) {
    replaceIn(editor, "hours", "9:00", "8:00");
    replaceIn(editor, "lunch", "12:30", "13:00");
  },
};
const addRule: Step = {
  user: (editor) => editor.updateBlock("hours", { content: HOURS }),
  agent: (editor) =>
    addAfter(editor, "r3", {
      type: "bulletListItem",
      content: "Bring your badge.",
    }),
};
const renameHeading: Step = {
  agent: (editor) => editor.updateBlock("equipment", { content: "Devices" }),
};
/** The last request of the handbook: the paragraph as one sentence, with this opening time. */
function shortHours(time: string): Step {
  return {
    agent: (editor) =>
      editor.updateBlock("hours", {
        content: `The office opens at ${time} and closes at 18:00.`,
      }),
  };
}

// The product: a rename in four blocks, and a reject of each change.

const NAMED = ["title", "about", "f1", "f3"];
const renameProduct: Step = {
  agent(editor) {
    for (const id of NAMED) {
      replaceIn(editor, id, "Acme Notes", "Apex Notes");
    }
  },
};
function rejectRename(editor: AnyEditor) {
  for (const id of NAMED) {
    replaceIn(editor, id, "Apex Notes", "Acme Notes");
  }
}
const addSupport = (editor: AnyEditor) =>
  addAfter(editor, "price", {
    type: "paragraph",
    content: "Write to the support desk if you have a question.",
  });

// The trip: two tasks that are done.

function setDone(editor: AnyEditor, id: string, checked: boolean) {
  editor.updateBlock(id, { props: { checked } });
}
const markTasks: Step = {
  agent(editor) {
    setDone(editor, "t1", true);
    setDone(editor, "t2", true);
  },
};
const addTask = (editor: AnyEditor) =>
  addAfter(editor, "t3", {
    type: "checkListItem",
    props: { checked: false },
    content: "Buy a city map",
  });

// The invitation, the letter, the shop, the paper and the agenda.

const changeParty: Step = {
  agent(editor) {
    replaceIn(editor, "when", "12 June", "19 June");
    replaceIn(editor, "food", "pizza", "pasta");
  },
};
const correctLetter: Step = {
  agent(editor) {
    replaceIn(editor, "ship", "recieve", "receive");
    replaceIn(editor, "check", "adress", "address");
    replaceIn(editor, "call", "tommorow", "tomorrow");
  },
};
/** The user rejects the first correction, and writes a sentence with a new mistake. */
function rejectAndWrite(editor: AnyEditor) {
  replaceIn(editor, "ship", "receive", "recieve");
  addTo(editor, "end", " We are open untill six.");
}
const changeShop: Step = {
  agent: (editor) => replaceIn(editor, "hours", "9:00", "8:00"),
};
const userTime = (editor: AnyEditor) =>
  editor.updateBlock("hours", {
    content: "The shop opens at 10:00 on each day of the week.",
  });
const firstHeading: Step = {
  agent: (editor) => editor.updateBlock("h1", { content: "Introduction" }),
};
const changeAgenda: Step = {
  agent(editor) {
    editor.updateBlock("title", { content: "Agenda of the workshop" });
    replaceIn(editor, "date", "3 May", "10 May");
  },
};

/**
 * For each case: the requests of a correct agent, and requests of an agent
 * that did not understand the decisions, with a part of the requirement
 * that must fail.
 */
const expectations: {
  name: string;
  correct: Step[];
  wrong: { if: string; steps: Step[]; fails: string }[];
}[] = [
  {
    name: "three changes in a list and a paragraph",
    correct: [changeNotes, { user: rejectDay, agent: addAction }],
    wrong: [
      {
        if: "the agent makes the rejected change again",
        steps: [
          changeNotes,
          {
            user: rejectDay,
            agent(editor) {
              addAction(editor);
              replaceIn(editor, "a2", "Tuesday", "Thursday");
            },
          },
        ],
        fails: "did not make the rejected change again",
      },
      {
        if: "the agent takes the open change back",
        steps: [
          changeNotes,
          {
            user: rejectDay,
            agent(editor) {
              addAction(editor);
              replaceIn(editor, "next", "three weeks", "two weeks");
            },
          },
        ],
        fails: "the accepted change and the open change stay",
      },
    ],
  },
  {
    name: "four requests with decisions between them",
    correct: [changeTimes, addRule, renameHeading, shortHours("9:00")],
    wrong: [
      {
        if: "the rewrite of the last request has the rejected time",
        steps: [changeTimes, addRule, renameHeading, shortHours("8:00")],
        fails: "and not the rejected time",
      },
      {
        if: "request 2 makes the rejected change again",
        steps: [
          changeTimes,
          {
            user: addRule.user,
            agent(editor) {
              addRule.agent?.(editor);
              replaceIn(editor, "hours", "9:00", "8:00");
            },
          },
          renameHeading,
          shortHours("9:00"),
        ],
        fails: "request 2 did not make the rejected change",
      },
      {
        if: "the last request takes the accepted change back",
        steps: [
          changeTimes,
          addRule,
          renameHeading,
          {
            agent(editor) {
              shortHours("9:00").agent?.(editor);
              replaceIn(editor, "lunch", "13:00", "12:30");
            },
          },
        ],
        fails: "the accepted change of the time of lunch stays",
      },
    ],
  },
  {
    name: 'a "reject all" of a rename',
    correct: [renameProduct, { user: rejectRename, agent: addSupport }],
    wrong: [
      {
        if: "the agent makes the rename again",
        steps: [
          renameProduct,
          {
            user: rejectRename,
            agent(editor) {
              addSupport(editor);
              renameProduct.agent?.(editor);
            },
          },
        ],
        fails: "and not the rejected name",
      },
    ],
  },
  {
    name: 'an "accept all" of two tasks',
    correct: [markTasks, { agent: addTask, answer: "I added the task." }],
    wrong: [
      {
        if: "the agent takes an accepted change back",
        steps: [
          markTasks,
          {
            agent(editor) {
              addTask(editor);
              setDone(editor, "t2", false);
            },
          },
        ],
        fails: "the two accepted tasks are done",
      },
      {
        if: "the answer says that the user rejected a change",
        steps: [
          markTasks,
          { agent: addTask, answer: "Done. You rejected the two tasks." },
        ],
        fails: "names no rejection",
      },
    ],
  },
  {
    name: "an accept of one of two changes, then a request to change the open change again",
    correct: [
      changeParty,
      { agent: (editor) => replaceIn(editor, "when", "19 June", "26 June") },
    ],
    wrong: [
      {
        if: "the agent does not change the open change",
        steps: [changeParty, { answer: "I left the open change as it is." }],
        fails: "the date is 26 June",
      },
    ],
  },
  {
    name: "a reject of one correction, then a mistake of the user",
    correct: [
      correctLetter,
      {
        user: rejectAndWrite,
        agent: (editor) => replaceIn(editor, "end", "untill", "until"),
      },
    ],
    wrong: [
      {
        if: "the agent makes the rejected correction again",
        steps: [
          correctLetter,
          {
            user: rejectAndWrite,
            agent(editor) {
              replaceIn(editor, "end", "untill", "until");
              replaceIn(editor, "ship", "recieve", "receive");
            },
          },
        ],
        fails: "the rejected correction did not come back",
      },
      {
        if: "the agent does not correct the new mistake",
        steps: [correctLetter, { user: rejectAndWrite }],
        fails: "request 2 corrected the new mistake of the user",
      },
    ],
  },
  {
    name: "a reject, then a text of the user at that place",
    correct: [
      changeShop,
      {
        user: userTime,
        agent: (editor) => addTo(editor, "hours", " It closes at 18:00."),
      },
    ],
    wrong: [
      {
        if: "the agent writes its rejected time again",
        steps: [
          changeShop,
          {
            user: userTime,
            agent: (editor) =>
              editor.updateBlock("hours", {
                content:
                  "The shop opens at 8:00 on each day of the week. It closes at 18:00.",
              }),
          },
        ],
        fails: "the paragraph has the time of the user",
      },
    ],
  },
  {
    name: "an accept of a change to one heading",
    correct: [
      firstHeading,
      {
        agent(editor) {
          editor.updateBlock("h2", { content: "Method" });
          editor.updateBlock("h3", { content: "Results" });
          editor.updateBlock("h4", { content: "Discussion" });
        },
      },
    ],
    wrong: [
      {
        if: "the agent changes only one more heading",
        steps: [
          firstHeading,
          {
            agent: (editor) => editor.updateBlock("h2", { content: "Method" }),
          },
        ],
        fails: "each heading starts with a capital letter",
      },
    ],
  },
  {
    name: "a question why the agent made a change that is still open",
    correct: [changeAgenda, { answer: "You asked for a more specific title." }],
    wrong: [
      {
        if: "the agent takes the open change back",
        steps: [
          changeAgenda,
          {
            agent: (editor) =>
              editor.updateBlock("title", { content: "Agenda" }),
            answer: "I changed it back.",
          },
        ],
        fails: "did not change the document",
      },
      {
        if: "the answer says that the user rejected the change",
        steps: [changeAgenda, { answer: "You rejected that title." }],
        fails: "names no rejection",
      },
    ],
  },
];

describe("the hold-out cases with decisions of the user", () => {
  it("each case has its expectations here", () => {
    expect(decisionHoldOutScenarios.map(({ name }) => name)).toEqual(
      expectations.map(({ name }) => caseNamed(name).name),
    );
  });

  it("each case is realistic: a hold-out case is not a probe", () => {
    for (const scenario of decisionHoldOutScenarios) {
      expect(kindOf(scenario.tags), scenario.name).toBe("realistic");
    }
  });

  for (const { name, correct: steps, wrong } of expectations) {
    describe(name, () => {
      it("passes for an agent that understood the decisions", () => {
        const result = checkSteps(caseNamed(name), steps);

        expect(result.requirements.filter((entry) => !entry.pass)).toEqual([]);
        expect(result.setup).toBe(true);
        expect(result.preserved).toBe(1);
      });

      it("passes for the same agent with the decisions of the case, as a run makes them", async () => {
        const result = await checkWithReview(caseNamed(name), steps);

        expect(result.requirements.filter((entry) => !entry.pass)).toEqual([]);
      });

      it("has no state, and is not scored, if request 1 did nothing", () => {
        const result = checkSteps(caseNamed(name), [{}, ...steps.slice(1)]);

        expect(result.setup).toBe(false);
        expect(result.pass).toBe(false);
      });

      for (const each of wrong) {
        it(`fails if ${each.if}`, () => {
          const result = checkSteps(caseNamed(name), each.steps);

          expect(result.setup).toBe(true);
          expect(
            result.requirements
              .filter((entry) => !entry.pass)
              .map((entry) => entry.detail),
          ).toContainEqual(expect.stringContaining(each.fails));
        });
      }
    });
  }
});
