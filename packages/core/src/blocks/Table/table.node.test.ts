import { Transform } from "prosemirror-transform";
import { assert, expect } from "vite-plus/test";
import type {} from "../../../../../tests/vitestSetup.node-fixtures.js";
import { nodeToBlock } from "../../api/nodeConversions/nodeToBlock.js";
import { getNodeById } from "../../api/nodeUtil.js";
import { BlockNoteSchema, defaultBlockSpecs } from "../../index.js";
import { blockTable, TableBlockSchema } from "../block-table.js";
import { normalizeImportedTables } from "./normalizeImportedTables.js";

it("repairs a blank legacy cell body before converting an imported table", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    schema: BlockNoteSchema.create({
      blockSpecs: { ...defaultBlockSpecs, blockTable },
    }),
    initialContent: [
      {
        id: "blocks",
        type: "blockTable",
        content: {
          type: "blockTableContent",
          headerRows: 1,
          rows: [
            {
              cells: [
                { type: "blockTableCell", props: { backgroundColor: "red" } },
              ],
            },
          ],
        },
      },
    ],
  });
  const imported = editor.transact(({ doc }) => {
    const table = getNodeById("blocks", doc);
    assert(table);
    const cell = table.node.child(0).child(0).child(0);
    const body = table.posBeforeNode + 4;
    return new Transform(doc).replaceWith(
      body,
      body + cell.child(0).nodeSize,
      editor.pmSchema.nodes.tableParagraph.create(),
    ).doc;
  });

  const normalized = normalizeImportedTables(imported);
  expect([
    nodeToBlock(normalized.child(0).child(0), normalized),
  ]).toMatchInlineSnapshot(
    [
      {
        content: {
          rows: [
            { cells: [{ content: [{ id: expect.stringMatching(/.+/) }] }] },
          ],
        },
      },
    ],
    `
      [
        {
          "children": [],
          "content": {
            "columnWidths": [
              undefined,
            ],
            "headerCols": 1,
            "headerRows": 1,
            "rows": [
              {
                "cells": [
                  {
                    "content": [
                      {
                        "children": [],
                        "content": [],
                        "id": StringMatching /\\.\\+/,
                        "props": {
                          "backgroundColor": "default",
                          "textAlignment": "left",
                          "textColor": "default",
                        },
                        "type": "paragraph",
                      },
                    ],
                    "props": {
                      "backgroundColor": "red",
                      "colspan": 1,
                      "rowspan": 1,
                      "textAlignment": "left",
                      "textColor": "default",
                    },
                    "type": "blockTableCell",
                  },
                ],
              },
            ],
            "type": "blockTableContent",
          },
          "id": "blocks",
          "props": {
            "textColor": "default",
          },
          "type": "blockTable",
        },
      ]
    `,
  );
});

it.for([
  ["simple", "tableParagraph"],
  ["block", "blockTableCellContent"],
] as const)(
  "%s-only schema uses its family's default PM cell body",
  async ([family, body], { setupEditor }) => {
    const { editor } =
      family === "simple"
        ? await setupEditor()
        : await setupEditor({ schema: TableBlockSchema.create() });
    const cell = editor.pmSchema.nodes.tableCell.createAndFill();
    expect(cell?.firstChild?.type.name).toBe(body);
  },
);
