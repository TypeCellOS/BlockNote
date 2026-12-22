/* eslint-disable jest/valid-title */
import {
  BlockNoteEditor,
  BlockNoteSchema,
  expandPMRangeToWords,
} from "@blocknote/core";
import { blockTable } from "@blocknote/core/blocks/block-table";
import { describe, expect } from "vite-plus/test";
import { addOperationTestCases } from "../../../../testUtil/cases/addOperationTestCases.js";
import { combinedOperationsTestCases } from "../../../../testUtil/cases/combinedOperationsTestCases.js";
import { deleteOperationTestCases } from "../../../../testUtil/cases/deleteOperationTestCases.js";
import type {
  DocumentOperationTestCase,
  SetupTestEditor,
} from "../../../../testUtil/cases/index.js";
import { updateOperationTestCases } from "../../../../testUtil/cases/updateOperationTestCases.js";

import { AddBlocksToolCall } from "../../base-tools/createAddBlocksTool.js";
import { UpdateBlockToolCall } from "../../base-tools/createUpdateBlockTool.js";
import { DeleteBlockToolCall } from "../../base-tools/delete.js";
import { tools } from "./index.js";

// Helper function to create a mock stream from operations
import { AIExtension } from "../../../../AIExtension.js";
import { StreamToolExecutor } from "../../../../streamTool/StreamToolExecutor.js";
import { StreamTool } from "../../../../streamTool/streamTool.js";
import { getExpectedEditor } from "../../../../testUtil/cases/index.js";
import { validateRejectingResultsInOriginalDoc } from "../../../../testUtil/suggestChangesTestUtil.js";

async function* createMockStream(
  ...operations: {
    operation:
      | AddBlocksToolCall<any>
      | UpdateBlockToolCall<any>
      | DeleteBlockToolCall;
    isUpdateToPreviousOperation?: boolean;
    isPossiblyPartial?: boolean;
  }[]
) {
  for (const op of operations) {
    yield {
      isUpdateToPreviousOperation: false,
      isPossiblyPartial: false,
      metadata: undefined,
      ...op,
    };
  }
}
// Helper function to process operations and return results
async function executeTestCase(
  setupEditor: SetupTestEditor,
  editor: BlockNoteEditor<any, any, any>,
  testCase: DocumentOperationTestCase,
) {
  const originalDoc = editor.transact(({ doc }) => doc);
  let selection: { from: number; to: number } | undefined =
    testCase.getTestSelection?.(editor);

  if (selection) {
    selection = expandPMRangeToWords(originalDoc, {
      $from: originalDoc.resolve(selection.from),
      $to: originalDoc.resolve(selection.to),
    });
  }

  const streamTools = [
    tools.add(editor, { idsSuffixed: true, withDelays: false }),
    tools.update(editor, {
      idsSuffixed: true,
      withDelays: false,
      updateSelection: selection,
    }),
    tools.delete(editor, { idsSuffixed: true, withDelays: false }),
  ];

  const stream = createMockStream(
    ...testCase.baseToolCalls.map((u) => ({ operation: u })),
  );

  const executor = new StreamToolExecutor(streamTools as StreamTool<any>[]); // TODO: fix cast

  await executor.execute(stream);

  validateRejectingResultsInOriginalDoc(editor, originalDoc);

  editor.getExtension(AIExtension)?.acceptChanges();
  expect(editor.document).toEqual(
    (await getExpectedEditor(setupEditor, testCase)).document,
  );
}

it("excludes only block tables from JSON add and update", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    schema: BlockNoteSchema.create().extend({ blockSpecs: { blockTable } }),
    initialContent: [
      { id: "p", type: "paragraph" },
      {
        id: "table",
        type: "table",
        content: { type: "tableContent", rows: [{ cells: ["A"] }] },
      },
      {
        id: "blockTable",
        type: "blockTable",
        content: {
          type: "blockTableContent",
          rows: [{ cells: [{ type: "blockTableCell", content: [] }] }],
        },
      },
    ],
  });
  const options = { idsSuffixed: false, withDelays: false };
  const add = tools.add(editor, options);
  const update = tools.update(editor, options);
  const paragraph = { type: "paragraph" };
  for (const type of ["table", "blockTable"]) {
    const supported = type === "table";
    for (const block of [
      { type },
      { ...paragraph, children: [{ ...paragraph, children: [{ type }] }] },
    ]) {
      expect(
        add.validate({
          type: "add",
          referenceId: "p",
          position: "after",
          blocks: [block],
        }).ok,
      ).toBe(supported);
      expect(update.validate({ type: "update", id: "p", block }).ok).toBe(
        supported,
      );
    }
    for (const block of [{ props: { backgroundColor: "blue" } }, paragraph]) {
      expect(update.validate({ type: "update", id: type, block }).ok).toBe(
        supported,
      );
    }
  }
  expect(
    update.validate({
      type: "update",
      id: "p",
      block: { children: [paragraph] },
    }).ok,
  ).toBe(true);
});

describe("Add", () => {
  for (const testCase of addOperationTestCases) {
    it(testCase.description, async ({ setupEditor }) => {
      const editor = await testCase.editor(setupEditor);

      await executeTestCase(setupEditor, editor, testCase);
    });
  }
});

describe("Update", () => {
  for (const testCase of updateOperationTestCases) {
    it(testCase.description, async ({ setupEditor }) => {
      const editor = await testCase.editor(setupEditor);

      await executeTestCase(setupEditor, editor, testCase);
    });
  }
});

describe("Delete", () => {
  for (const testCase of deleteOperationTestCases) {
    it(testCase.description, async ({ setupEditor }) => {
      const editor = await testCase.editor(setupEditor);
      const startDocLength = editor.document.length;
      await executeTestCase(setupEditor, editor, testCase);

      expect(editor.document.length).toBe(
        startDocLength - testCase.baseToolCalls.length,
      );
    });
  }
});

describe("Combined", () => {
  for (const testCase of combinedOperationsTestCases) {
    it(testCase.description, async ({ setupEditor }) => {
      const editor = await testCase.editor(setupEditor);

      await executeTestCase(setupEditor, editor, testCase);
    });
  }
});
