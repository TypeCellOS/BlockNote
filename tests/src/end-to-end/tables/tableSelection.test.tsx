import type { PartialBlock } from "@blocknote/core";
import { assert, expect } from "vite-plus/test";
import { clickAt, mouseSequence } from "../../commands/browser/blockDrag.js";
import { MOD } from "../../commands/browser/keyboard.js";
import { userEvent } from "../../utils/context.js";

const table = {
  id: "grid",
  type: "table",
  content: {
    type: "tableContent",
    rows: [{ cells: ["Alpha", "Bravo"] }, { cells: ["Charlie", "Delta"] }],
  },
} satisfies PartialBlock;

const surroundingBlocks = [
  { id: "before", type: "paragraph", content: "Before the table" },
  table,
  { id: "after", type: "paragraph", content: "After the table" },
] satisfies PartialBlock[];

async function dragSelection(from: Element, to: Element, endOffset: number) {
  const start = from.getBoundingClientRect();
  const end = to.getBoundingClientRect();
  await mouseSequence([
    { type: "move", x: start.left + 2, y: start.top + start.height / 2 },
    { type: "down" },
    {
      type: "move",
      x: end.left + endOffset,
      y: end.top + end.height / 2,
      steps: 25,
    },
    { type: "up" },
  ]);
}

it.fails("returns all selected cells in the cut blocks (#1922)", async ({
  setupEditor,
  onTestFinished,
}) => {
  const { editor } = await setupEditor({ initialContent: [table] });
  const cells = editor.domElement!.querySelectorAll("td > p");
  expect(cells).toHaveLength(4);
  onTestFinished(() => mouseSequence([{ type: "up" }]));
  await dragSelection(cells[0], cells[3], 12);
  expect(editor.domElement!.querySelectorAll(".selectedCell")).toHaveLength(4);

  expect(editor.getSelectionCutBlocks().blocks).toMatchObject([
    {
      type: "table",
      content: {
        rows: [
          {
            cells: [
              { content: [{ text: "Alpha" }] },
              { content: [{ text: "Bravo" }] },
            ],
          },
          {
            cells: [
              { content: [{ text: "Charlie" }] },
              { content: [{ text: "Delta" }] },
            ],
          },
        ],
      },
    },
  ]);
});

it("selects the whole document on repeated Ctrl/Cmd+A inside a table (#3017)", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({ initialContent: surroundingBlocks });
  const cell = editor.domElement!.querySelector("td > p");
  assert(cell);
  await userEvent.click(cell);
  await userEvent.keyboard(`{${MOD}>}aa{/${MOD}}`);
  expect(editor.getSelection()?.blocks.map((block) => block.id)).toEqual([
    "before",
    "grid",
    "after",
  ]);
});

it.fails("extends a mouse selection from a cell into the next paragraph (#3017)", async ({
  setupEditor,
  onTestFinished,
}) => {
  const { editor } = await setupEditor({ initialContent: surroundingBlocks });
  const cell = editor.domElement!.querySelector("td > p");
  const after = editor.domElement!.querySelector(
    '[data-id="after"] .bn-inline-content',
  );
  assert(cell && after);
  onTestFinished(() => mouseSequence([{ type: "up" }]));
  await dragSelection(cell, after, 55);
  expect(editor.getSelection()?.blocks.map((block) => block.id)).toEqual([
    "grid",
    "after",
  ]);
});

it("includes a table when dragging between surrounding paragraphs (#3017)", async ({
  setupEditor,
  onTestFinished,
}) => {
  const { editor } = await setupEditor({ initialContent: surroundingBlocks });
  const before = editor.domElement!.querySelector(
    '[data-id="before"] .bn-inline-content',
  );
  const after = editor.domElement!.querySelector(
    '[data-id="after"] .bn-inline-content',
  );
  assert(before && after);
  onTestFinished(() => mouseSequence([{ type: "up" }]));
  await dragSelection(before, after, 55);
  expect(editor.getSelection()?.blocks.map((block) => block.id)).toEqual([
    "before",
    "grid",
    "after",
  ]);
});

it("inserts a paragraph when pressing Enter at the gap before a leading table (#2195)", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({ initialContent: [table] });
  editor.focus();
  editor.setTextCursorPosition(table.id, "start");
  await userEvent.keyboard("{ArrowUp}");
  expect(
    editor.domElement!.querySelector(".ProseMirror-gapcursor"),
  ).not.toBeNull();
  await userEvent.keyboard("{Enter}");
  expect(editor.document.slice(0, 2).map((block) => block.type)).toEqual([
    "paragraph",
    "table",
  ]);
});

it("finishes selecting multiline cell text before Shift+Down selects the next cell (#3357)", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    initialContent: [
      {
        ...table,
        content: {
          type: "tableContent",
          rows: [
            { cells: ["First line\nSecond line\nLast line", "Beside"] },
            { cells: ["Next row", "Beside it"] },
          ],
        },
      },
    ],
  });
  const cell = editor.domElement!.querySelector("td > p");
  assert(cell);
  const bounds = cell.getBoundingClientRect();
  expect(bounds.height).toBeGreaterThan(40);
  await clickAt(bounds.left + 1, bounds.top + 6);
  await userEvent.keyboard("{Shift>}{ArrowDown}{ArrowDown}{ArrowDown}{/Shift}");

  expect(editor.getSelectedText()).toBe("First line\nSecond line\nLast line");
  expect(editor.domElement!.querySelectorAll(".selectedCell")).toHaveLength(0);

  await userEvent.keyboard("{Shift>}{ArrowDown}{/Shift}");
  expect(editor.domElement!.querySelectorAll(".selectedCell")).toHaveLength(2);
});
