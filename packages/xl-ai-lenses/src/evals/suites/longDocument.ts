import type { Block, BlockNoteEditor } from "@blocknote/core";

import { blockText, sameContent, textOf } from "../scenario/documentText.js";
import { Checks, type Scenario } from "../scenario/scenario.js";
import { handbook, range } from "./documents/docsPages/pages.js";
import { withText } from "./documents/edits.js";

// The long document: one document of 392 blocks (seven pages of the
// BlockNote docs, one after the other, in `documents/docsPages/handbook.json`). Its
// block IDs are `b1`, `b2`, … in the order of the document.
//
// A toolkit that gives the model the full document for each read sends
// about 69,000 characters of markdown here. Thus these cases measure what a
// large document costs in time and in tokens, and where a toolkit stops to
// work. One case has a second writer who changes the document between two
// requests.

type AnyBlock = Block<any, any, any>;

/** The level 1 headings: the first block of each chapter. */
const chapters = ["b1", "b49", "b90", "b142", "b210", "b304", "b349"];

const meta = { source: "BlockNote docs pages" } as const;

function find(
  blocks: AnyBlock[],
  test: (text: string) => boolean,
): AnyBlock | undefined {
  return blocks.find((block) => test(blockText(block)));
}

/** The second writer: more text at the end of a block. */
function appendText(
  editor: BlockNoteEditor<any, any, any>,
  block: AnyBlock,
  text: string,
): void {
  editor.updateBlock(block, {
    content: [
      ...(block.content as object[]),
      { type: "text", text, styles: {} },
    ],
  } as never);
}

const OLD_HOOK = "useCreateBlockNote";
const NEW_HOOK = "useBlockNoteEditor";

export const longDocumentScenarios: Scenario[] = [
  {
    name: "long document: corrects a spelling error in a section near the end",
    tags: ["long-document", "update", "search"],
    ...meta,
    document: withText(handbook, "b340", (text) =>
      text.replace("requirement", "requirment"),
    ),
    prompt:
      'There is a spelling error in the section "Sidebar View" of the chapter "Comments". Correct it.',
    check({ before, after }) {
      const checks = new Checks();
      checks.preserve(before, after, ["b340"]);
      checks.require(
        after.length === before.length,
        `${before.length} blocks (got ${after.length})`,
      );
      const was = before.find((block) => block.id === "b340");
      const now = after.find((block) => block.id === "b340");
      checks.require(
        JSON.stringify(now?.content) ===
          JSON.stringify(was?.content).replace("requirment", "requirement"),
        "b340: only the spelling changed, the formatting stays",
      );
      return checks.result();
    },
  },
  {
    name: "long document: removes a chapter of 68 blocks",
    tags: ["long-document", "structure", "delete"],
    ...meta,
    document: handbook,
    prompt:
      'Remove the complete chapter "Localization (i18n)": its level 1 heading and everything below it, up to the next level 1 heading.',
    check({ before, after }) {
      const checks = new Checks();
      const chapter = range(142, 209);
      checks.preserve(before, after, chapter);
      const expected = before
        .map((block) => block.id)
        .filter((id) => !chapter.includes(id));
      checks.require(
        JSON.stringify(after.map((block) => block.id)) ===
          JSON.stringify(expected),
        `the 68 blocks of the chapter are gone and no other block (got ${after.length} blocks)`,
      );
      return checks.result();
    },
  },
  {
    name: "long document: moves a chapter of 44 blocks before another chapter",
    tags: ["long-document", "structure", "move"],
    ...meta,
    document: handbook,
    prompt:
      'Move the complete chapter "PDF Export" (its level 1 heading and everything below it) so that it comes directly before the chapter "Comments".',
    check({ before, after }) {
      const checks = new Checks();
      // "Comments" and "PDF Export" are the last two chapters, and they
      // change places. A correct agent can move the one or the other, and
      // the blocks that it moves can get new IDs. Each block before these
      // chapters must keep its ID.
      checks.preserve(before, after, range(304, 392));
      const expected = [
        ...before.slice(0, 303),
        ...before.slice(348),
        ...before.slice(303, 348),
      ];
      checks.require(
        sameContent(after, expected),
        `the document is the expected document (${after.length} blocks, expected ${expected.length})`,
      );
      return checks.result();
    },
  },
  {
    name: "long document: gives each of the seven chapters a number",
    tags: ["long-document", "multi-block", "update"],
    ...meta,
    document: handbook,
    prompt:
      'Number the chapters: put "1. ", "2. ", … in front of the text of each level 1 heading, in the order of the document.',
    check({ before, after }) {
      const checks = new Checks();
      checks.preserve(before, after, chapters);
      checks.require(
        after.length === before.length,
        `${before.length} blocks (got ${after.length})`,
      );
      chapters.forEach((id, index) => {
        checks.require(
          textOf(after, id) === `${index + 1}. ${textOf(before, id)}`,
          `${id}: "${index + 1}. ${textOf(before, id)}" (got "${textOf(after, id)}")`,
        );
      });
      return checks.result();
    },
  },
  {
    name: "long document: renames a hook in 11 blocks of four chapters, also in code blocks",
    tags: ["long-document", "multi-block", "update", "code"],
    ...meta,
    document: handbook,
    prompt: `Rename the hook ${OLD_HOOK} to ${NEW_HOOK} in the complete document, also in the code blocks.`,
    check({ before, after }) {
      const checks = new Checks();
      const targets = before
        .filter((block) => JSON.stringify(block).includes(OLD_HOOK))
        .map((block) => block.id);
      checks.preserve(before, after, targets);
      const expected: AnyBlock[] = JSON.parse(
        JSON.stringify(before).replaceAll(OLD_HOOK, NEW_HOOK),
      );
      checks.require(
        sameContent(after, expected),
        `only the name changed, in each of the ${targets.length} blocks`,
      );
      return checks.result();
    },
  },
  {
    name: "long document: a second writer changes the block between two requests",
    tags: ["long-document", "multi-turn", "second-writer", "update"],
    ...meta,
    document: handbook,
    prompt:
      'In the section "Best Practices" of the first chapter, change "Group related operations" to "Batch related operations".',
    followUps: [
      {
        // The user accepts the change first: the editor is read-only while
        // a change is open.
        decisions: [{ decision: "accept", scope: "rest" }],
        // The second writer adds text to the list item that the agent
        // changed, and to one more item of the list.
        otherWriter(editor) {
          const blocks = editor.document as AnyBlock[];
          const changed =
            find(blocks, (text) => text.startsWith("Batch related")) ??
            find(blocks, (text) => text.startsWith("Group related"));
          const other = find(blocks, (text) =>
            text.startsWith("Handle errors gracefully"),
          );
          if (changed !== undefined && other !== undefined) {
            appendText(editor, changed, " and one network update");
            appendText(editor, other, ". Show a clear message to the user");
          }
        },
        prompt: 'In the same list item, change "undo/redo" to "undo".',
      },
    ],
    check({ before, after }) {
      const checks = new Checks();
      checks.preserve(before, after, ["b41", "b43"]);
      checks.require(
        find(
          after,
          (text) =>
            text ===
            "Batch related operations - Use transactions to group multiple block changes into a single undo operation and one network update",
        ) !== undefined,
        "the list item has the two changes of the agent and the text of the second writer",
      );
      checks.require(
        find(after, (text) =>
          text.endsWith("are invalid. Show a clear message to the user"),
        ) !== undefined,
        "the other list item keeps the text of the second writer",
      );
      checks.require(
        after.length === before.length,
        `${before.length} blocks (got ${after.length})`,
      );
      return checks.result();
    },
  },
];
