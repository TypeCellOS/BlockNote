import { expect } from "vite-plus/test";
import * as Y from "yjs";
import type {} from "../../../../tests/vitestSetup.node-fixtures.js";
import { BlockNoteSchema } from "../index.js";
import { blockTable } from "../blocks/block-table.js";
import { blocksToYXmlFragment, yXmlFragmentToBlocks } from "./utils.js";
import { migrateYjsTablesToBlockTables } from "./index.js";

it("migrates only tables in one syncable update before binding", async ({
  setupEditor,
  onTestFinished,
}) => {
  const { editor: source } = await setupEditor({
    initialContent: [
      {
        id: "parent",
        type: "paragraph",
        content: "Keep",
        children: [
          {
            id: "a",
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
      {
        id: "b",
        type: "table",
        content: { type: "tableContent", rows: [{ cells: ["Other"] }] },
      },
    ],
  });
  const { editor: target } = await setupEditor({
    schema: BlockNoteSchema.create()
      .except({ blockSpecs: ["table"] })
      .extend({ blockSpecs: { blockTable } }),
  });
  const doc = new Y.Doc();
  onTestFinished(() => doc.destroy());
  const peer = new Y.Doc();
  onTestFinished(() => peer.destroy());
  const fragment = blocksToYXmlFragment(
    source,
    source.document,
    doc.getXmlFragment("editor"),
  );
  Y.applyUpdate(peer, Y.encodeStateAsUpdate(doc));
  const before = fragment.querySelector("paragraph");
  const updates: Uint8Array[] = [];
  doc.on("update", (update: Uint8Array) => updates.push(update));
  expect(migrateYjsTablesToBlockTables(fragment)).toBe(2);
  expect(migrateYjsTablesToBlockTables(fragment)).toBe(0);
  expect(updates).toHaveLength(1);
  expect(before).toBeTruthy();
  expect(fragment.querySelector("paragraph")).toBe(before);
  Y.applyUpdate(peer, updates[0]);
  const blocks = yXmlFragmentToBlocks(target, peer.getXmlFragment("editor"));
  expect(blocks).toEqual(yXmlFragmentToBlocks(target, fragment));
  expect(blocks[0]).toMatchObject({
    id: "parent",
    children: [
      {
        id: "a",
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
  expect(blocks[1]).toMatchObject({ id: "b", type: "blockTable" });
});
