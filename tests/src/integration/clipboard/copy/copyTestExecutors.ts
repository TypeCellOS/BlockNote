import { prettify } from "htmlfy";
import { expect } from "vite-plus/test";
import {
  BlockNoteEditor,
  BlockSchema,
  InlineContentSchema,
  StyleSchema,
} from "@blocknote/core";

import { initTestEditor } from "../../support/testUtil.js";
import { normalizeHTMLStyleAttribute } from "../../support/normalizeHTMLStyleAttribute.js";
import { copyToClipboard } from "../copyToClipboard.js";
import { CopyTestCase } from "./copyTestCase.js";

export const testCopyHTML = async <
  B extends BlockSchema,
  I extends InlineContentSchema,
  S extends StyleSchema,
>(
  editor: BlockNoteEditor<B, I, S>,
  testCase: CopyTestCase<B, I, S>,
  { checkMarkdown = false } = {},
) => {
  initTestEditor(editor, testCase.document, testCase.getCopySelection);

  const { externalHTML, markdown } = copyToClipboard(editor);
  const templateStart = '<template data-blocknote-clipboard="true">';
  const templateEnd = "</template>";
  expect(externalHTML.startsWith(templateStart)).toBe(true);
  expect(externalHTML.endsWith(templateEnd)).toBe(true);
  const html = externalHTML.slice(templateStart.length, -templateEnd.length);

  await expect(
    prettify(normalizeHTMLStyleAttribute(html), { tag_wrap: true }),
  ).toMatchFileSnapshot(`./__snapshots__/text/html/${testCase.name}.html`);
  if (checkMarkdown) {
    // Both payloads are produced by the same copy operation.
    await expect(markdown).toMatchFileSnapshot(
      `./__snapshots__/text/plain/${testCase.name}.md`,
    );
  }
};
