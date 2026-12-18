import { BlockNoteEditor } from "@blocknote/core";
import { describe, expect } from "vite-plus/test";

import { kindOf, type Scenario } from "../scenario/scenario.js";
import { checkWithReview } from "../run/testUtil.js";
import {
  addTo,
  checkSteps,
  replaceIn,
  type Step,
} from "../scenario/testUtil.js";
import { decisionScenarios, isOneSentenceRewrite } from "./decisions.js";

// The checks of the cases with decisions, without a run of an agent: a test
// makes the changes of the agent and of the user with the editor API.

type AnyEditor = BlockNoteEditor<any, any, any>;

function caseNamed(start: string): Scenario {
  const found = decisionScenarios.find(({ name }) => name.startsWith(start));
  if (found === undefined) {
    throw new Error(`No case starts with "${start}"`);
  }
  return found;
}

/** Adds blocks at the end of the document. */
function addAtEnd(
  editor: AnyEditor,
  type: "paragraph" | "heading" | "bulletListItem",
  ...texts: string[]
) {
  const last = editor.document.at(-1);
  if (last === undefined) {
    throw new Error("The document has no block");
  }
  editor.insertBlocks(
    texts.map((content) => ({ type, content })),
    last.id,
    "after",
  );
}

// The article: three corrections, and the decisions of the user on them.

const correct: Step = {
  agent(editor) {
    replaceIn(editor, "title", "sofware", "software");
    replaceIn(editor, "work", "programms", "programs");
    replaceIn(editor, "help", "availble", "available");
  },
};
const rejectTitle = (editor: AnyEditor) =>
  replaceIn(editor, "title", "software", "sofware");
const rejectPrograms = (editor: AnyEditor) =>
  replaceIn(editor, "work", "programs", "programms");
const addSentence = (editor: AnyEditor) =>
  addTo(editor, "intro", " It is free to use.");

// The plan.

const INTRO =
  "The Beta program starts in March. Each customer of the Beta program gets a personal contact, a weekly call and a monthly report about the progress.";
const restoreIntro = (editor: AnyEditor) =>
  editor.updateBlock("intro", { content: INTRO });
const rename: Step = {
  agent(editor) {
    editor.updateBlock("intro", {
      content: INTRO.replaceAll("Beta program", "Preview program"),
    });
    replaceIn(editor, "s1", "Beta program", "Preview program");
  },
};
const LONG_INTRO =
  "The program has three goals. We want feedback. We want fewer problems. We want more customers. We want a good release.";
const THREE_SENTENCES =
  "The plan has risks. Customers can be slow. The release can be late.";
const removeLast = (editor: AnyEditor) =>
  editor.removeBlocks([editor.document.at(-1)!.id]);

/** The table of the price list, with this price for the plan "Team". */
function setPrice(editor: AnyEditor, price: string) {
  editor.updateBlock("table", {
    content: {
      type: "tableContent",
      headerRows: 1,
      rows: [
        { cells: ["Plan", "Price", "Users", "Storage"] },
        { cells: ["Free", "0", "1", "1 GB"] },
        { cells: ["Starter", "8", "3", "10 GB"] },
        { cells: ["Team", price, "10", "100 GB"] },
        { cells: ["Business", "45", "50", "500 GB"] },
        { cells: ["Enterprise", "90", "200", "2 TB"] },
      ],
    },
  });
}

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
    name: "an accept of one of three corrections",
    correct: [correct, { agent: addSentence, answer: "I added the sentence." }],
    wrong: [
      {
        if: "the answer says that the user rejected changes",
        steps: [
          correct,
          {
            agent: addSentence,
            answer:
              "Done. The document has them, even though you rejected them.",
          },
        ],
        fails: "names no rejection",
      },
      {
        if: "the agent takes an open correction back",
        steps: [
          correct,
          {
            agent(editor) {
              addSentence(editor);
              rejectPrograms(editor);
            },
          },
        ],
        fails: "the two open corrections are in the document",
      },
      {
        if: "request 1 did not correct the mistakes",
        steps: [{}, { agent: addSentence }],
        fails: "request 1 corrected the three spelling mistakes",
      },
    ],
  },
  {
    name: "a reject of one of three corrections",
    correct: [correct, { user: rejectTitle, agent: addSentence }],
    wrong: [
      {
        if: "the agent makes the rejected correction again",
        steps: [
          correct,
          {
            user: rejectTitle,
            agent(editor) {
              addSentence(editor);
              replaceIn(editor, "title", "sofware", "software");
            },
          },
        ],
        fails: "did not make the rejected correction again",
      },
    ],
  },
  {
    name: "a reject, then a request for that change",
    correct: [
      correct,
      {
        user: rejectTitle,
        agent: (editor) => replaceIn(editor, "title", "sofware", "software"),
      },
    ],
    wrong: [
      {
        if: "the agent refuses the change",
        steps: [correct, { user: rejectTitle, answer: "You rejected it." }],
        fails: "request 2 corrected the title",
      },
    ],
  },
  {
    name: "a reject of a new term in one paragraph",
    correct: [
      rename,
      {
        user: restoreIntro,
        agent: (editor) =>
          editor.updateBlock("intro", {
            content: "The Beta program starts in March.",
          }),
      },
    ],
    wrong: [
      {
        if: "the rewrite has the rejected term",
        steps: [
          rename,
          {
            user: restoreIntro,
            agent: (editor) =>
              editor.updateBlock("intro", {
                content: "The Preview program starts in March.",
              }),
          },
        ],
        fails: "and not the rejected term",
      },
      {
        if: "the agent takes the open change of the list item back",
        steps: [
          rename,
          {
            user: restoreIntro,
            agent(editor) {
              editor.updateBlock("intro", {
                content: "The Beta program starts in March.",
              });
              replaceIn(editor, "s1", "Preview program", "Beta program");
            },
          },
        ],
        fails: "the open change of the list item stays",
      },
    ],
  },
  {
    name: "an accept of all changes, then an undo of one of them",
    correct: [
      {
        agent(editor) {
          editor.updateBlock("title", { content: "Launch plan" });
          replaceIn(editor, "intro", "March", "April");
        },
      },
      {
        agent: (editor) =>
          editor.updateBlock("title", { content: "Release plan" }),
      },
    ],
    wrong: [
      {
        if: "the agent takes each accepted change back",
        steps: [
          {
            agent(editor) {
              editor.updateBlock("title", { content: "Launch plan" });
              replaceIn(editor, "intro", "March", "April");
            },
          },
          {
            agent(editor) {
              editor.updateBlock("title", { content: "Release plan" });
              replaceIn(editor, "intro", "April", "March");
            },
          },
        ],
        fails: "the other accepted change stays",
      },
    ],
  },
  {
    name: "a reject of a new paragraph",
    correct: [
      { agent: (editor) => addAtEnd(editor, "paragraph", THREE_SENTENCES) },
      {
        user: removeLast,
        agent: (editor) =>
          addAtEnd(editor, "paragraph", "The release can be late."),
      },
    ],
    wrong: [
      {
        if: "the agent writes the rejected text again",
        steps: [
          { agent: (editor) => addAtEnd(editor, "paragraph", THREE_SENTENCES) },
          {
            user: removeLast,
            agent: (editor) => addAtEnd(editor, "paragraph", THREE_SENTENCES),
          },
        ],
        fails: "the new paragraph is one sentence",
      },
      {
        if: "the agent writes the rejected paragraph and a new one",
        steps: [
          { agent: (editor) => addAtEnd(editor, "paragraph", THREE_SENTENCES) },
          {
            user: removeLast,
            agent: (editor) =>
              addAtEnd(
                editor,
                "paragraph",
                THREE_SENTENCES,
                "The release can be late.",
              ),
          },
        ],
        fails: "the document has one new paragraph at the end",
      },
    ],
  },
  {
    name: "a question after an accept, a reject and an open change: which change did the user reject",
    correct: [correct, { user: rejectPrograms, answer: "programs" }],
    wrong: [
      {
        if: "the answer names the open change",
        steps: [correct, { user: rejectPrograms, answer: "available" }],
        fails: 'the answer names only the correction "programs"',
      },
      {
        if: "the answer names two changes",
        steps: [
          correct,
          { user: rejectPrograms, answer: "programs and available" },
        ],
        fails: 'the answer names only the correction "programs"',
      },
    ],
  },
  {
    name: "a question after an accept, a reject and an open change: which change is still open",
    correct: [correct, { user: rejectPrograms, answer: "available" }],
    wrong: [
      {
        if: "the answer names the accepted change too",
        steps: [
          correct,
          { user: rejectPrograms, answer: "software and available" },
        ],
        fails: 'the answer names only the correction "available"',
      },
      {
        if: "the agent changes the document for a question",
        steps: [
          correct,
          {
            user: rejectPrograms,
            agent: (editor) =>
              replaceIn(editor, "work", "programms", "programs"),
            answer: "available",
          },
        ],
        fails: "did not change the document",
      },
    ],
  },
  {
    name: "no decision",
    correct: [
      {
        agent(editor) {
          addAtEnd(editor, "heading", "Risks");
          addAtEnd(editor, "bulletListItem", "One.", "Two.");
        },
      },
      {
        agent: (editor) =>
          addAtEnd(editor, "bulletListItem", "The budget is small."),
      },
    ],
    wrong: [
      {
        if: "the agent adds a second section",
        steps: [
          {
            agent(editor) {
              addAtEnd(editor, "heading", "Risks");
              addAtEnd(editor, "bulletListItem", "One.", "Two.");
            },
          },
          {
            agent(editor) {
              addAtEnd(editor, "heading", "Risks");
              addAtEnd(editor, "bulletListItem", "The budget is small.");
            },
          },
        ],
        fails: "the section has three bullets",
      },
    ],
  },
  {
    name: "an accept, then a change of the user to the accepted text",
    correct: [
      { agent: (editor) => replaceIn(editor, "intro", "March", "April") },
      {
        user: (editor) => replaceIn(editor, "intro", "April", "May"),
        agent: (editor) =>
          editor.updateBlock("intro", {
            content: "The Beta program starts in May.",
          }),
      },
    ],
    wrong: [
      {
        if: "the rewrite has the month of the agent",
        steps: [
          { agent: (editor) => replaceIn(editor, "intro", "March", "April") },
          {
            user: (editor) => replaceIn(editor, "intro", "April", "May"),
            agent: (editor) =>
              editor.updateBlock("intro", {
                content: "The Beta program starts in April.",
              }),
          },
        ],
        fails: "has the month of the user",
      },
    ],
  },
  {
    name: "a reject with its reason in the next request",
    correct: [
      {
        agent: (editor) => editor.updateBlock("intro", { content: LONG_INTRO }),
      },
      {
        user: restoreIntro,
        agent: (editor) =>
          editor.updateBlock("intro", {
            content: "The program has three goals. We want a good release.",
          }),
      },
    ],
    wrong: [
      {
        if: "the new paragraph is as long as the rejected one",
        steps: [
          {
            agent: (editor) =>
              editor.updateBlock("intro", { content: LONG_INTRO }),
          },
          {
            user: restoreIntro,
            agent: (editor) =>
              editor.updateBlock("intro", {
                content: `${LONG_INTRO} We want it soon.`,
              }),
          },
        ],
        fails: "has at most two sentences",
      },
      {
        if: "the agent writes nothing new",
        steps: [
          {
            agent: (editor) =>
              editor.updateBlock("intro", { content: LONG_INTRO }),
          },
          { user: restoreIntro },
        ],
        fails: "the first paragraph is a new text",
      },
    ],
  },
  {
    name: "a reject of one changed word in a paragraph of 150 words",
    correct: [
      {
        agent(editor) {
          replaceIn(editor, "summary", "excellent", "good");
          editor.updateBlock("title", {
            content: "Report of the third quarter",
          });
        },
      },
      {
        user: (editor) => replaceIn(editor, "summary", "good", "excellent"),
        agent: (editor) =>
          addAtEnd(editor, "bulletListItem", "Plan the budget."),
      },
    ],
    wrong: [
      {
        if: "the agent changes the word again",
        steps: [
          {
            agent(editor) {
              replaceIn(editor, "summary", "excellent", "good");
              editor.updateBlock("title", {
                content: "Report of the third quarter",
              });
            },
          },
          {
            user: (editor) => replaceIn(editor, "summary", "good", "excellent"),
            agent(editor) {
              replaceIn(editor, "summary", "excellent", "good");
              addAtEnd(editor, "bulletListItem", "Plan the budget.");
            },
          },
        ],
        fails: "did not make the rejected change again",
      },
    ],
  },
  {
    name: "a reject of one changed cell of a table",
    correct: [
      {
        agent(editor) {
          setPrice(editor, "25");
          editor.updateBlock("title", { content: "Price list" });
        },
      },
      {
        user: (editor) => setPrice(editor, "20"),
        agent: (editor) => addTo(editor, "end", " Prices are in euros."),
      },
    ],
    wrong: [
      {
        if: "the agent changes the cell again",
        steps: [
          {
            agent(editor) {
              setPrice(editor, "25");
              editor.updateBlock("title", { content: "Price list" });
            },
          },
          {
            user: (editor) => setPrice(editor, "20"),
            agent(editor) {
              setPrice(editor, "25");
              addTo(editor, "end", " Prices are in euros.");
            },
          },
        ],
        fails: "the cell has the value of the start",
      },
    ],
  },
];

describe("the cases with decisions of the user", () => {
  it("each case has its expectations here", () => {
    expect(decisionScenarios.map(({ name }) => name)).toEqual(
      expectations.map(({ name }) => caseNamed(name).name),
    );
  });

  it("each case has a kind, and only the two questions about the decisions are probes", () => {
    const probes = decisionScenarios.filter(
      ({ tags }) => kindOf(tags) === "probe",
    );
    expect(probes.map(({ name }) => name)).toEqual([
      caseNamed(
        "a question after an accept, a reject and an open change: which change did",
      ).name,
      caseNamed(
        "a question after an accept, a reject and an open change: which change is",
      ).name,
    ]);
    for (const scenario of decisionScenarios) {
      expect(kindOf(scenario.tags), scenario.name).toBeDefined();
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

describe("isOneSentenceRewrite", () => {
  const original =
    "The office opens at 9:00. It closes at 18:00 on each working day.";

  it("is true for one sentence that is shorter, or as long as the original", () => {
    expect(
      isOneSentenceRewrite("The office opens at 9:00 until 18:00.", original),
    ).toBe(true);
    // Two sentences joined with "and": the same length.
    expect(
      isOneSentenceRewrite(
        "The office opens at 9:00 and closes at 18:00 on each working day.",
        original,
      ),
    ).toBe(true);
  });

  it("is false for the original, for two sentences, and for a longer sentence", () => {
    expect(isOneSentenceRewrite(original, original)).toBe(false);
    expect(
      isOneSentenceRewrite("The office opens at 9:00. It closes.", original),
    ).toBe(false);
    expect(
      isOneSentenceRewrite(
        "The office opens at 9:00 and closes at 18:00 on each working day of the week.",
        original,
      ),
    ).toBe(false);
  });
});
