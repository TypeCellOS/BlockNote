import { BlockNoteEditor, type Block } from "@blocknote/core";
import { describe, expect } from "vite-plus/test";

import { blockText } from "../scenario/documentText.js";
import type { RequestSummary } from "../scenario/scenario.js";
import { conversationScenarios } from "./conversations.js";

type AnyEditor = BlockNoteEditor<any, any, any>;

const scenario = conversationScenarios.find((entry) =>
  entry.name.startsWith("conversation:"),
)!;
const undoScenario = conversationScenarios.find((entry) =>
  entry.name.startsWith("undo: a heading"),
)!;

/** The result of an undo case for a document after the two requests. */
function checkUndo(
  edit: (editor: AnyEditor) => void,
  changed: [boolean, boolean],
) {
  const editor = BlockNoteEditor.create({
    initialContent: undoScenario.document,
    trailingBlock: false,
  });
  const before = editor.document as Block<any, any, any>[];
  edit(editor);
  return undoScenario.check({
    before,
    after: editor.document as Block<any, any, any>[],
    requests: changed.map((value) => ({
      answer: "Done.",
      changed: value,
      // The check of an undo case does not read the document of a request.
      document: [],
    })),
  });
}

/** The ten requests as a correct agent does them, with the editor API. */
function correctAgent(editor: AnyEditor) {
  editor.updateBlock("intro", {
    content: "This document describes the plan for the beta of the editor.",
  });
  editor.updateBlock("goals", { props: { level: 3 } });
  const [item] = editor.insertBlocks(
    [{ type: "bulletListItem", content: "Ship the beta" }],
    "g2",
    "after",
  );
  editor.removeBlocks([item.id]);
  editor.insertBlocks(
    [{ type: "bulletListItem", content: "Ship the beta" }],
    "g1",
    "before",
  );
  for (const block of editor.document) {
    const text = blockText(block as Block<any, any, any>);
    if (/beta/i.test(text)) {
      editor.updateBlock(block.id, {
        content: text
          .replaceAll("beta", "preview")
          .replaceAll("Beta", "Preview"),
      });
    }
  }
  editor.updateBlock("goals", { props: { level: 2 } });
  const [table] = editor.insertBlocks(
    [
      {
        type: "table",
        content: {
          type: "tableContent",
          headerRows: 1,
          rows: [{ cells: ["Task", "Owner"] }, { cells: ["Docs", "Ana"] }],
        },
      },
    ],
    "g2",
    "after",
  );
  editor.updateBlock(table.id, {
    content: {
      type: "tableContent",
      headerRows: 1,
      rows: [
        { cells: ["Task", "Owner"] },
        { cells: ["Docs", "Ana"] },
        { cells: ["Tests", "Ben"] },
      ],
    },
  });
  editor.removeBlocks(["risk"]);
}

// The check of the conversation does not read the document of a request.
const correctRequests: RequestSummary[] = Array.from({ length: 10 }, (_, i) =>
  i === 4
    ? { answer: "Write the docs for the beta", changed: false, document: [] }
    : { answer: "Done.", changed: true, document: [] },
);

function check(edit: (editor: AnyEditor) => void, requests: RequestSummary[]) {
  const editor = BlockNoteEditor.create({
    initialContent: scenario.document,
    trailingBlock: false,
  });
  const before = editor.document as Block<any, any, any>[];
  edit(editor);
  return scenario.check({
    before,
    after: editor.document as Block<any, any, any>[],
    requests,
  });
}

describe("undo cases", () => {
  it("passes if the document is the document of the start again and each request made a change", () => {
    const result = checkUndo(
      (editor) => {
        editor.updateBlock("goals", { props: { level: 3 } });
        editor.updateBlock("goals", { props: { level: 2 } });
      },
      [true, true],
    );
    expect(result.requirements.filter((entry) => !entry.pass)).toEqual([]);
  });

  it("fails if the change stays", () => {
    const result = checkUndo(
      (editor) => {
        editor.updateBlock("goals", { props: { level: 3 } });
      },
      [true, true],
    );
    expect(result.pass).toBe(false);
  });

  it("fails if a block outside the change is different, and counts it as damage", () => {
    const result = checkUndo(
      (editor) => {
        editor.updateBlock("goals", { props: { level: 3 } });
        editor.updateBlock("goals", { props: { level: 2 } });
        editor.updateBlock("end", { content: "A different last line." });
      },
      [true, true],
    );
    expect(result.pass).toBe(false);
    expect(result.preserved).toBeLessThan(1);
  });

  it("fails if a request made no change: an agent that does nothing does not pass", () => {
    expect(checkUndo(() => undefined, [false, false]).pass).toBe(false);
    expect(checkUndo(() => undefined, [true, false]).pass).toBe(false);
  });
});

describe("conversation cases", () => {
  it("passes for a correct agent", () => {
    const result = check(correctAgent, correctRequests);
    expect(result.requirements.filter((entry) => !entry.pass)).toEqual([]);
    expect(result.preserved).toBe(1);
  });

  it("fails on the document without a change", () => {
    expect(check(() => undefined, correctRequests).pass).toBe(false);
  });

  it("fails if one request did the wrong thing: the heading keeps level 3", () => {
    const result = check((editor) => {
      correctAgent(editor);
      editor.updateBlock("goals", { props: { level: 3 } });
    }, correctRequests);
    expect(result.pass).toBe(false);
  });

  it("fails if the question changed the document or has the wrong answer", () => {
    const edited = correctRequests.map((request, index) =>
      index === 4 ? { ...request, changed: true } : request,
    );
    expect(check(correctAgent, edited).pass).toBe(false);
    const wrong = correctRequests.map((request, index) =>
      index === 4 ? { ...request, answer: "Ship the beta" } : request,
    );
    expect(check(correctAgent, wrong).pass).toBe(false);
  });
});
