import {
  type Block,
  BlockNoteEditor,
  type PartialBlock,
} from "@blocknote/core";
import { en } from "@blocknote/core/locales";

import { en as aiEn } from "../../locales.js";
import { getDefaultAIMenuItems } from "../../react/index.js";
import { plainText, textOf } from "../scenario/documentText.js";
import { Checks, type Scenario } from "../scenario/scenario.js";

// Requests about the place of the cursor, as the AI menu sends them: the
// default items of the menu when no text is selected, and a request that
// the user types. In most cases the cursor is in an empty block, which the
// markdown of the document does not show. In one case it is at the end of a
// paragraph with text. Each case has one request.
//
// The check of a case requires new text at the place of the cursor, and no
// change at a different place. It does not judge the new text.

type AnyBlock = Block<any, any, any>;
type Document = PartialBlock<any, any, any>[];

/** The ID of the empty paragraph of the cursor. */
const EMPTY_ID = "empty";

/** The blocks with the empty paragraph of the cursor at `index`. */
function withEmptyBlockAt(blocks: Document, index: number): Document {
  return [
    ...blocks.slice(0, index),
    { id: EMPTY_ID, type: "paragraph" },
    ...blocks.slice(index),
  ];
}

/** An article with a title, two paragraphs, and a heading with a list. It has no tasks. */
const article: Document = [
  {
    id: "title",
    type: "heading",
    props: { level: 1 },
    content: "Open source software",
  },
  {
    id: "intro",
    type: "paragraph",
    content:
      "Open source software has source code that each person can read, change and share.",
  },
  {
    id: "contrast",
    type: "paragraph",
    content:
      "Proprietary software is different: only the company that makes it can see and change its code.",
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
];

/** The notes of a meeting, without a summary. */
const meetingNotes: Document = [
  {
    id: "title",
    type: "heading",
    props: { level: 1 },
    content: "Meeting of the web team, 4 March",
  },
  {
    id: "design",
    type: "paragraph",
    content:
      "The design of the new start page is ready. The texts are not final yet: Dana writes them this week.",
  },
  {
    id: "speed",
    type: "paragraph",
    content:
      "Ana thinks that the page loads too slowly on phones. Ben tests it on three older phones before the next meeting.",
  },
  { id: "launch", type: "heading", props: { level: 2 }, content: "Launch" },
  {
    id: "date",
    type: "paragraph",
    content:
      "The launch stays on 20 March. Chris tells the support team about the date.",
  },
];

/** A guide with two sections and no introduction. */
const guide: Document = [
  {
    id: "install",
    type: "heading",
    props: { level: 2 },
    content: "Installation",
  },
  {
    id: "steps",
    type: "paragraph",
    content:
      "Download the installer of Convertly, run it, and follow the steps on the screen.",
  },
  { id: "usage", type: "heading", props: { level: 2 }, content: "Usage" },
  {
    id: "convert",
    type: "paragraph",
    content:
      "Open Convertly, choose a file and click Convert. The PDF file goes into the folder of the original file.",
  },
];

/**
 * The default items of the AI menu that send a request about the place of
 * the cursor, by their keys (see `getDefaultAIMenuItems`).
 */
type CursorItem = "continue_writing" | "summarize" | "action_items";

/**
 * The request that a default item of the AI menu sends when no text is
 * selected, for example after "/ai" on an empty line. The case gets the
 * text of the package: a change of that text changes the case.
 */
function menuRequest(key: CursorItem): string {
  const editor = BlockNoteEditor.create({ dictionary: { ...en, ai: aiEn } });
  const item = getDefaultAIMenuItems(editor, "user-input").find(
    (candidate) => candidate.key === key,
  );
  let request: string | undefined;
  item?.onItemClick({
    submit: (text) => {
      request = text;
    },
    setPrompt: () => {},
    retry: () => {},
    close: () => {},
  });
  if (request === undefined) {
    throw new Error(`The AI menu has no item "${key}" that sends a request`);
  }
  return request;
}

/**
 * A place in a document: after the block `previous` and before the block
 * `next`. `undefined` for the start or the end of the document.
 */
type Place = { previous: string | undefined; next: string | undefined };

/** The place of a block of the document: the blocks around it. */
function placeOf(blocks: AnyBlock[], id: string): Place {
  const index = blocks.findIndex((block) => block.id === id);
  return {
    previous: index > 0 ? blocks[index - 1].id : undefined,
    next: index < blocks.length - 1 ? blocks[index + 1].id : undefined,
  };
}

/** The blocks at a place. None if a block around the place is not in the document. */
function blocksAt(blocks: AnyBlock[], { previous, next }: Place): AnyBlock[] {
  const ids = blocks.map(({ id }) => id);
  const start = previous === undefined ? 0 : ids.indexOf(previous) + 1;
  const end = next === undefined ? ids.length : ids.indexOf(next);
  // `indexOf` gives -1 for a block that is not in the document.
  if ((previous !== undefined && start === 0) || end === -1) {
    return [];
  }
  return blocks.slice(start, end);
}

/** The place as a text for a person. */
function placeText({ previous, next }: Place): string {
  return `after ${previous ?? "the start"} and before ${next ?? "the end"}`;
}

/**
 * Requires new text at the place, and no new block at a different place.
 * Returns the blocks at the place in `after`.
 */
function requireNewTextAt(
  checks: Checks,
  before: AnyBlock[],
  after: AnyBlock[],
  place: Place,
): AnyBlock[] {
  const atPlace = blocksAt(after, place);
  const text = plainText(atPlace);
  checks.require(
    text !== "",
    `new text is at the place of the cursor, ${placeText(place)} (got ${JSON.stringify(text)})`,
  );
  requireNoNewBlockElsewhere(checks, before, after, atPlace);
  return atPlace;
}

/**
 * Requires that each new block of `after` (a block that `before` does not
 * have) is one of the blocks at the place of the cursor.
 */
function requireNoNewBlockElsewhere(
  checks: Checks,
  before: AnyBlock[],
  after: AnyBlock[],
  atPlace: AnyBlock[],
) {
  const known = new Set([...before, ...atPlace].map(({ id }) => id));
  const elsewhere = after.filter(({ id }) => !known.has(id));
  checks.require(
    elsewhere.length === 0,
    elsewhere.length === 0
      ? "no new block is at a different place"
      : `new blocks are at a different place: ${JSON.stringify(plainText(elsewhere))}`,
  );
}

/** True if a block of the list, or a child block in it, has the type. */
function hasBlockOfType(blocks: AnyBlock[], type: string): boolean {
  return blocks.some(
    (block) => block.type === type || hasBlockOfType(block.children, type),
  );
}

/**
 * A case with the cursor in the empty paragraph. Its check requires new
 * text at the place of the empty paragraph: the agent can write into it or
 * next to it. `requireMore` adds the requirements of the request for the
 * blocks at that place.
 */
function emptyBlockCase(options: {
  name: string;
  tags: string[];
  source: string;
  document: Document;
  prompt: string;
  requireMore?: (checks: Checks, atPlace: AnyBlock[]) => void;
}): Scenario {
  return {
    name: options.name,
    tags: ["cursor", "add", "empty-block", ...options.tags],
    source: options.source,
    document: options.document,
    cursorAtEndOf: EMPTY_ID,
    prompt: options.prompt,
    check({ before, after }) {
      const checks = new Checks();
      checks.preserve(before, after, [EMPTY_ID]);
      const atPlace = requireNewTextAt(
        checks,
        before,
        after,
        placeOf(before, EMPTY_ID),
      );
      options.requireMore?.(checks, atPlace);
      return checks.result();
    },
  };
}

/** The test of the AI menu that found the cases with an empty block. */
const QA_SESSION = "a test session of the AI menu, 13 December 2026";

export const cursorScenarios: Scenario[] = [
  emptyBlockCase({
    name: "Continue Writing in an empty block in the middle: the new text is at the place of the empty block",
    tags: ["menu-command"],
    source: QA_SESSION,
    document: withEmptyBlockAt(article, 3),
    prompt: menuRequest("continue_writing"),
  }),
  emptyBlockCase({
    name: "a typed request in an empty block between two paragraphs: the new sentence is at the place of the empty block",
    tags: ["typed-request"],
    source: QA_SESSION,
    document: withEmptyBlockAt(article, 2),
    prompt: "Write one sentence about the history of open source.",
  }),
  emptyBlockCase({
    name: "Add Action Items in an empty block at the end of a document without tasks: a checklist at the end",
    tags: ["menu-command", "check-list"],
    source: QA_SESSION,
    document: withEmptyBlockAt(article, article.length),
    prompt: menuRequest("action_items"),
    requireMore(checks, atPlace) {
      checks.require(
        hasBlockOfType(atPlace, "checkListItem"),
        "the new text at the place of the cursor has a check list item",
      );
    },
  }),
  emptyBlockCase({
    name: "Summarize in an empty block at the end: the summary is at the end",
    tags: ["menu-command"],
    source: QA_SESSION,
    document: withEmptyBlockAt(meetingNotes, meetingNotes.length),
    prompt: menuRequest("summarize"),
  }),
  emptyBlockCase({
    name: "Continue Writing in an empty block at the start: the new text is before the first heading",
    tags: ["menu-command"],
    source: "synthetic",
    document: withEmptyBlockAt(guide, 0),
    prompt: menuRequest("continue_writing"),
  }),
  // The cursor in a block with text: the agent gets that block and its
  // text before the cursor.
  {
    name: "Continue Writing at the end of a paragraph with text: the new text follows that paragraph",
    tags: ["cursor", "add", "text-block", "menu-command"],
    source: "synthetic",
    document: article,
    cursorAtEndOf: "contrast",
    prompt: menuRequest("continue_writing"),
    check({ before, after }) {
      const checks = new Checks();
      checks.preserve(before, after, ["contrast"]);
      // The new text can be in the paragraph, after its text, or in new
      // blocks after the paragraph.
      const old = textOf(before, "contrast");
      const now = textOf(after, "contrast");
      checks.require(
        now.startsWith(old),
        `the paragraph of the cursor keeps its text (got ${JSON.stringify(now)})`,
      );
      const atPlace = blocksAt(after, {
        previous: "contrast",
        next: "benefits",
      });
      const added = `${now.slice(old.length)}\n${plainText(atPlace)}`.trim();
      checks.require(
        added !== "",
        `new text follows the text of the paragraph of the cursor (got ${JSON.stringify(added)})`,
      );
      requireNoNewBlockElsewhere(checks, before, after, atPlace);
      return checks.result();
    },
  },
];
