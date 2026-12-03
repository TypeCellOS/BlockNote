import { describe, expect } from "vite-plus/test";

import { flattenBlocks } from "./util/blocks/flatten.js";
import type { LensBlock } from "./model.js";
import {
  getDocumentText,
  htmlFormat,
  markdownFormat,
  plainTextFormat,
  type TextFormat,
  updateDocument,
} from "./index.js";
import type { SetupEditor } from "../../../../../tests/src/commands/browser/setupEditor.js";
import { canonicalText } from "./testUtil/canonical.js";
import { textStages } from "./testUtil/stages.js";
import { createRandom, randomEdits } from "./testUtil/random.js";
import {
  randomRichDocument,
  randomTextEdit,
  richSchema,
} from "./testUtil/richRandom.js";

/**
 * The laws on random documents with all kinds of blocks (see
 * `randomRichDocument`), with random edits of characters, lines and blocks.
 * `projection/projectDocument.fuzz.test.ts` examines the projection of the
 * same documents.
 */
const SEEDS = Array.from({ length: 150 }, (_, i) => i + 1);

/**
 * `known` are the seeds that fail since the merge of main. Markdown: the
 * markdown of main loses an empty paragraph (pull request #3450 repairs it).
 * HTML: an HTML text without blocks gives no block (#3400), and the editor
 * keeps one empty paragraph.
 */
describe.each([
  { name: "markdown", format: markdownFormat, known: [9, 135] },
  {
    name: "HTML",
    format: htmlFormat,
    known: [
      27, 29, 33, 38, 44, 48, 53, 56, 57, 62, 73, 80, 92, 97, 98, 109, 110, 131,
    ],
  },
  { name: "plain text", format: plainTextFormat, known: [] },
] satisfies { name: string; format: TextFormat; known: number[] }[])(
  "random documents with all kinds of blocks ($name)",
  ({ name, format, known }) => {
    async function keepsTheLaws(seed: number, setupEditor: SetupEditor) {
      const random = createRandom(seed * 7919 + name.length);
      const { editor } = await setupEditor({
        mountType: false,
        schema: richSchema,
        initialContent: randomRichDocument(random),
      });
      const text = getDocumentText(editor, format);

      // GetPut.
      expect(textStages(editor, format, text).operations).toEqual([]);

      const edited = randomEdits(random, text, randomTextEdit);
      const update = updateDocument(editor, {
        format,
        text: edited,
      });
      if (update.error !== undefined) {
        // A random edit of HTML markup can give HTML that does not fit the
        // schema. That is an expected error.
        expect(update.error).toBe("invalid-document");
        return;
      }

      // Each ID identifies one block.
      const ids = flattenBlocks(editor.document as LensBlock[]).map(
        ({ block }) => block.id,
      );
      expect(new Set(ids).size).toBe(ids.length);
      // PutGet, modulo the normalization of the format.
      expect(
        canonicalText(editor, format, getDocumentText(editor, format)),
      ).toBe(canonicalText(editor, format, edited));
      // PutTwice.
      expect(textStages(editor, format, edited).operations).toEqual([]);
    }

    it.for(SEEDS.filter((seed) => !known.includes(seed)))(
      "keeps the laws for seed %i",
      (seed, { setupEditor }) => keepsTheLaws(seed, setupEditor),
    );
    it.fails.for(known)(
      "KNOWN: keeps the laws for seed %i",
      (seed, { setupEditor }) => keepsTheLaws(seed, setupEditor),
    );
  },
);
