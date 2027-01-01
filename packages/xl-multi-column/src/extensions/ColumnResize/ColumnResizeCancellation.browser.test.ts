import { BlockNoteSchema } from "@blocknote/core";
import { SideMenuExtension } from "@blocknote/core/extensions";
import { assert, expect } from "vite-plus/test";
import { commands } from "../../../../../tests/src/commands/transport.js";
import { blockTable } from "../../../../core/src/blocks/block-table.js";
import { withMultiColumn } from "../../blocks/schema.js";

const schema = withMultiColumn(BlockNoteSchema.create());

it("keeps the side menu hidden when a block-cell resize starts under a stationary pointer", async ({
  setupEditor,
  page,
  userEvent,
  positionalMouse,
  onTestFinished,
}) => {
  const blockTableSchema = withMultiColumn(
    BlockNoteSchema.create()
      .except({ blockSpecs: ["table"] })
      .extend({ blockSpecs: { blockTable } }),
  );
  const table: typeof blockTableSchema.PartialBlock = {
    id: "table",
    type: "blockTable",
    content: {
      type: "blockTableContent",
      columnWidths: [320],
      rows: [
        {
          cells: [
            {
              type: "blockTableCell",
              content: [
                {
                  type: "columnList",
                  children: ["left", "right"].map((id) => ({
                    id,
                    type: "column" as const,
                    children: [{ type: "paragraph" as const, content: id }],
                  })),
                },
              ],
            },
          ],
        },
      ],
    },
  };
  const { editor } = await setupEditor({
    schema: blockTableSchema,
    initialContent: [
      table,
      {
        id: "outside",
        type: "paragraph",
        content: "Outside\nOutside\nOutside\nOutside",
      },
    ],
  });
  const column = editor.domElement?.querySelector('[data-id="left"]');
  assert(column);
  const rect = column.getBoundingClientRect();
  const point = {
    x: Math.floor(rect.right) - 3,
    y: Math.floor(rect.top + rect.height / 2),
  };
  editor.removeBlocks(["table"]);
  editor.setTextCursorPosition("outside", "end");
  editor.focus();
  expect(
    document
      .elementFromPoint(point.x, point.y)
      ?.closest("[data-id]")
      ?.getAttribute("data-id"),
  ).toBe("outside");
  await positionalMouse({ type: "move", ...point });
  const handle = page.getByRole("button", {
    name: editor.dictionary.side_menu.drag_handle_label,
    exact: true,
  });
  await expect.element(handle).toBeVisible();
  await userEvent.keyboard("{ArrowLeft}");
  await expect.element(handle).not.toBeInTheDocument();

  editor.insertBlocks([table], "outside", "before");
  await expect
    .poll(() =>
      document
        .elementFromPoint(point.x, point.y)
        ?.closest(".bn-block-column")
        ?.getAttribute("data-id"),
    )
    .toBe("left");
  const owner = "stationary-layout-column-resize";
  onTestFinished(() => positionalMouse({ type: "cancel", owner }));
  await positionalMouse({ type: "down", owner });
  await expect
    .poll(() => editor.getExtension(SideMenuExtension)?.menuFrozen)
    .toBe(true);
  expect(editor.getExtension(SideMenuExtension)?.store.state?.show).not.toBe(
    true,
  );
  await expect.element(handle).not.toBeInTheDocument();
  await positionalMouse({ type: "up", owner });
});

it("can resize another boundary after a column is removed during a drag", async ({
  setupEditor,
  onTestFinished,
}) => {
  const { editor } = await setupEditor({
    schema,
    initialContent: [
      {
        type: "columnList",
        children: ["a", "b", "c"].map((id) => ({
          id,
          type: "column" as const,
          children: [{ type: "paragraph" as const, content: id }],
        })),
      },
    ],
  });
  let pointerDown = false;
  onTestFinished(async () => {
    if (pointerDown) {
      await commands.positionalMouse({ type: "up" });
    }
  });

  function column(id: string) {
    return editor.domElement!.querySelector<HTMLElement>(`[data-id="${id}"]`)!;
  }

  function boundaryPoint(id: string) {
    const rect = column(id).getBoundingClientRect();
    return { x: rect.right - 3, y: rect.top + rect.height / 2 };
  }

  function width(id: string) {
    const block = editor.getBlock(id);
    if (block?.type !== "column") {
      throw new Error(`Expected column ${id}`);
    }
    return block.props.width;
  }

  const first = boundaryPoint("a");
  pointerDown = true;
  await commands.positionalMouse(
    { type: "move", ...first },
    { type: "down" },
    { type: "move", x: first.x + 10, y: first.y },
  );
  expect(width("a")).toBeGreaterThan(1);

  editor.removeBlocks(["a"]);
  await commands.positionalMouse({ type: "up" });
  pointerDown = false;

  const second = boundaryPoint("b");
  await commands.positionalMouse({ type: "move", ...second });
  await expect
    .poll(() => column("b").classList.contains("bn-column-resize-border"))
    .toBe(true);

  const before = [width("b"), width("c")];
  pointerDown = true;
  await commands.positionalMouse(
    { type: "down" },
    { type: "move", x: second.x + 12, y: second.y },
    { type: "up" },
  );
  pointerDown = false;
  const after = [width("b"), width("c")];
  expect(after[0]).toBeGreaterThan(before[0]);
  expect(after[1]).toBeLessThan(before[1]);

  await commands.positionalMouse({
    type: "move",
    x: second.x + 24,
    y: second.y,
  });
  expect([width("b"), width("c")]).toEqual(after);
});
