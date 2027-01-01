import { BlockNoteSchema, createBlockSpec, getBlock } from "@blocknote/core";
import { expect, vi } from "vite-plus/test";

import { AIExtension } from "../../../AIExtension.js";
import type { AddBlocksToolCall } from "../base-tools/createAddBlocksTool.js";
import type { UpdateBlockToolCall } from "../base-tools/createUpdateBlockTool.js";
import { tools } from "./tools/index.js";
import { createHTMLRebaseTool } from "./tools/rebaseTool.js";

it("retains a block whose nonempty HTML projects to zero blocks", async ({
  setupEditor,
}) => {
  const decoration = createBlockSpec(
    { type: "decoration", content: "none", propSchema: {} },
    {
      render: () => ({ dom: document.createElement("span") }),
      toExternalHTML: () => ({ dom: document.createElement("span") }),
    },
  );
  const { editor } = await setupEditor({
    mountType: false,
    schema: BlockNoteSchema.create().extend({
      blockSpecs: { decoration: decoration() },
    }),
    extensions: [AIExtension()],
    initialContent: [{ id: "decoration", type: "decoration" }],
  });

  const { doc } = createHTMLRebaseTool("decoration", editor);

  expect(getBlock(doc, "decoration")).toEqual(editor.getBlock("decoration"));
});

it("accepts an HTML insertion next to an omitted upload placeholder", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    mountType: false,
    extensions: [AIExtension()],
    initialContent: [{ id: "media", type: "image" }],
  });
  const add = tools
    .add(editor, { idsSuffixed: false, withDelays: false })
    .executor();
  const operation: AddBlocksToolCall<string> = {
    type: "add",
    referenceId: "media",
    position: "after",
    blocks: ["<p>New text</p>"],
  };

  await add.execute({
    operation,
    isUpdateToPreviousOperation: false,
    isPossiblyPartial: false,
    metadata: undefined,
  });
  editor.getExtension(AIExtension)!.acceptChanges();

  expect(editor.document).toMatchObject([
    { id: "media", type: "image", props: { url: "" } },
    { type: "paragraph", content: [{ text: "New text" }] },
  ]);
});

it("ignores a completed HTML update containing only a source-less video", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    mountType: false,
    extensions: [AIExtension()],
    initialContent: [{ id: "target", type: "paragraph", content: "Original" }],
  });
  const onBlockUpdate = vi.fn();
  const update = tools
    .update(editor, { idsSuffixed: false, withDelays: false, onBlockUpdate })
    .executor();
  const operation: UpdateBlockToolCall<string> = {
    type: "update",
    id: "target",
    block: "<video></video>",
  };

  await update.execute({
    operation,
    isUpdateToPreviousOperation: false,
    isPossiblyPartial: false,
    metadata: undefined,
  });

  expect(onBlockUpdate).not.toHaveBeenCalled();
  expect(editor.getBlock("target")?.content).toMatchObject([
    { type: "text", text: "Original" },
  ]);
});
