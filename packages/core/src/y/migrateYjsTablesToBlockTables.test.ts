import * as Y from "@y/y";
import { assert, expect } from "vite-plus/test";
import type {} from "../../../../tests/vitestSetup.node-fixtures.js";
import { BlockNoteSchema } from "../index.js";
import { blockTable } from "../blocks/block-table.js";
import {
  blocksToYDoc,
  migrateYjsTablesToBlockTables,
  yDocToBlocks,
} from "./index.js";

it("migrates nested @y/y tables in a single update without replacing the parent", async ({
  setupEditor,
  onTestFinished,
}) => {
  const { editor } = await setupEditor();
  const doc = blocksToYDoc(editor, [
    {
      id: "parent",
      type: "paragraph",
      content: "Keep",
      children: [
        {
          id: "nested",
          type: "table",
          content: {
            type: "tableContent",
            headerRows: 1,
            columnWidths: [120, 150],
            rows: [
              {
                cells: [
                  {
                    type: "tableCell",
                    props: { colspan: 2 },
                    content: [
                      { type: "text", text: "Title", styles: { bold: true } },
                    ],
                  },
                ],
              },
              { cells: ["Body", ""] },
            ],
          },
        },
      ],
    },
  ]);
  onTestFinished(() => doc.destroy());
  const peer = new Y.Doc();
  onTestFinished(() => peer.destroy());
  Y.applyUpdateV2(peer, Y.encodeStateAsUpdateV2(doc));
  const root = doc.get("prosemirror");
  const group = root.get(0);
  assert(group instanceof Y.Node);
  const parent = group.get(0);
  const updates: Uint8Array[] = [];
  doc.on("updateV2", (update) => updates.push(update));
  expect(migrateYjsTablesToBlockTables(root)).toBe(1);
  expect(migrateYjsTablesToBlockTables(root)).toBe(0);
  expect(updates).toHaveLength(1);
  expect(root.get(0)).toBe(group);
  expect(group.get(0)).toBe(parent);
  Y.applyUpdateV2(peer, updates[0]);
  const { editor: target } = await setupEditor({
    schema: BlockNoteSchema.create()
      .except({ blockSpecs: ["table"] })
      .extend({ blockSpecs: { blockTable } }),
  });
  const blocks = yDocToBlocks(target, peer);
  expect(blocks).toEqual(yDocToBlocks(target, doc));
  expect(blocks[0]).toMatchObject({
    id: "parent",
    children: [
      {
        id: "nested",
        type: "blockTable",
        content: {
          headerRows: 1,
          columnWidths: [120, 150],
          rows: [
            {
              cells: [
                {
                  props: { colspan: 2 },
                  content: [
                    {
                      type: "paragraph",
                      content: [{ text: "Title", styles: { bold: true } }],
                    },
                  ],
                },
              ],
            },
            {
              cells: [
                { content: [{ content: [{ text: "Body" }] }] },
                { content: [{ type: "paragraph", content: [] }] },
              ],
            },
          ],
        },
      },
    ],
  });
});
