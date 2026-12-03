import { BlockNoteEditor } from "@blocknote/core";
import { describe, expect } from "vite-plus/test";

import type { SetupEditor } from "../../../../../tests/src/commands/browser/setupEditor.js";

import {
  getDocumentText,
  markdownFormat,
  type TextFormat,
  updateDocument,
} from "./index.js";
import { canonicalText } from "./testUtil/canonical.js";
import { textStages } from "./testUtil/stages.js";
import {
  createRandom,
  type Random,
  randomDocument,
  randomDocumentWithColumns,
  randomEdit,
  randomEdits,
  randomLineEdit,
} from "./testUtil/random.js";
import { type Codec, formatCases } from "./testUtil/codecs.js";
import { valid } from "./testUtil/valid.js";
import { columnSchema } from "./testUtil/fixtures.js";

/**
 * Property tests: the laws (see `api.laws.test.ts`) on random documents with
 * random edits. Each case has a seed. To examine a failed case, run its seed
 * again.
 */

const LAW_SEEDS = Array.from({ length: 200 }, (_, i) => i + 1);
const LINE_EDIT_SEEDS = Array.from({ length: 400 }, (_, i) => i + 1000);
const COLUMN_SEEDS = Array.from({ length: 100 }, (_, i) => i + 1);

/**
 * HTML seeds that fail because of a known problem of core (see "Problems in
 * BlockNote" in the README): the HTML parse ignores `data-nesting-level`. In
 * these seeds, a list item becomes the first child of a list item, before a
 * hidden child, and HTML then shows it as nested.
 */
const HTML_NESTING_SEEDS = { laws: [] as number[], columns: [81] };

/**
 * HTML seeds that fail since the merge of main: an HTML text without blocks
 * gives no block (#3400), and the editor keeps one empty paragraph.
 */
const HTML_EMPTY_TEXT_SEEDS = { columns: [7, 87] };

/**
 * Makes random edits to the text of the editor, writes the text back, and
 * examines GetPut, PutGet and PutTwice.
 */
function expectLaws(
  editor: BlockNoteEditor<any, any, any>,
  format: TextFormat,
  codec: Codec,
  random: Random,
) {
  const text = getDocumentText(editor, format);

  // GetPut.
  expect(textStages(editor, format, text).operations).toEqual([]);

  const edited = randomEdits(random, text, (random, text) =>
    randomEdit(random, text, codec),
  );
  const update = valid(updateDocument(editor, { format, text: edited }));
  expect(update.warnings).toEqual([]);

  // PutGet, modulo the normalization of the format.
  expect(canonicalText(editor, format, getDocumentText(editor, format))).toBe(
    canonicalText(editor, format, edited),
  );

  // PutTwice.
  expect(textStages(editor, format, edited).operations).toEqual([]);
}

describe.each(formatCases)("$name", ({ name, format, codec }) => {
  const known = (seeds: number[]) => (name === "HTML" ? seeds : []);
  const lawSeeds = LAW_SEEDS.filter(
    (seed) => !known(HTML_NESTING_SEEDS.laws).includes(seed),
  );
  const columnSeeds = COLUMN_SEEDS.filter(
    (seed) =>
      !known(HTML_NESTING_SEEDS.columns).includes(seed) &&
      !known(HTML_EMPTY_TEXT_SEEDS.columns).includes(seed),
  );

  async function keepsTheLawsWithColumns(
    seed: number,
    setupEditor: SetupEditor,
  ) {
    const random = createRandom(seed);
    const { editor } = await setupEditor({
      mountType: false,
      schema: columnSchema,
      initialContent: randomDocumentWithColumns(
        random,
      ) as (typeof columnSchema.PartialBlock)[],
    });
    expectLaws(editor, format, codec, random);
  }

  it.for(lawSeeds)(
    "keeps the laws for seed %i",
    async (seed, { setupEditor }) => {
      const random = createRandom(seed);
      const { editor } = await setupEditor({
        mountType: false,
        initialContent: randomDocument(random),
      });
      expectLaws(editor, format, codec, random);
    },
  );

  it.for(columnSeeds)(
    "keeps the laws for a document with columns, for seed %i",
    (seed, { setupEditor }) => keepsTheLawsWithColumns(seed, setupEditor),
  );
  it.fails.for(known(HTML_EMPTY_TEXT_SEEDS.columns))(
    "KNOWN: keeps the laws for a document with columns, for seed %i",
    (seed, { setupEditor }) => keepsTheLawsWithColumns(seed, setupEditor),
  );
});

/**
 * The laws for edits that change the structure in markdown: the nesting of
 * list items, block types and checkboxes (see `randomLineEdit`).
 */
describe("markdown, edits of lines", () => {
  const format = markdownFormat;
  it.for(LINE_EDIT_SEEDS)(
    "keeps the laws for seed %i",
    async (seed, { setupEditor }) => {
      const random = createRandom(seed);
      const { editor } = await setupEditor({
        mountType: false,
        initialContent: randomDocument(random),
      });
      const edited = randomEdits(
        random,
        getDocumentText(editor, format),
        randomLineEdit,
      );
      const update = valid(updateDocument(editor, { format, text: edited }));
      expect(update.warnings).toEqual([]);

      // PutGet, modulo the normalization of the format.
      expect(
        canonicalText(editor, format, getDocumentText(editor, format)),
      ).toBe(canonicalText(editor, format, edited));
      // PutTwice.
      expect(textStages(editor, format, edited).operations).toEqual([]);
    },
  );
});
