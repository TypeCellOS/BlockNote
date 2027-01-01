import type { PartialBlock } from "@blocknote/core";
import { describe, expect, type TestContext } from "vite-plus/test";
import type { BrowserContext } from "../../../../../../tests/src/fixtures/editor.js";
import { TableCellMergeButton } from "./TableCellMergeButton.js";
const viewProps = {
  formattingToolbar: false,
  linkToolbar: false,
  sideMenu: false,
  slashMenu: false,
  tableHandles: false,
};
const initialContent = [
  {
    id: "table",
    type: "table",
    content: {
      type: "tableContent",
      rows: [
        { cells: ["Left", "Right"] },
        { cells: ["Bottom left", "Bottom right"] },
      ],
    },
  },
  { id: "text", type: "paragraph", content: "Keep this text" },
] satisfies PartialBlock[];
async function setupSelectedCells({
  setupEditor,
  page,
  positionalMouse,
  onTestFinished,
}: Pick<BrowserContext, "setupEditor" | "page" | "positionalMouse"> &
  Pick<TestContext, "onTestFinished">) {
  const { editor, rerender } = await setupEditor({
    initialContent,
    tables: { splitCells: true },
    props: viewProps,
    children: <TableCellMergeButton />,
    outside: ({ children }) => (
      <>
        {children}
        <button>After editor</button>
      </>
    ),
  });
  const before = editor.document;
  const cells = page.getByRole("cell");
  const first = cells.nth(0).element().getBoundingClientRect();
  const second = cells.nth(1).element().getBoundingClientRect();
  onTestFinished(() => positionalMouse({ type: "cancel", owner: "merge" }));
  async function selectCells() {
    await positionalMouse(
      { type: "move", x: first.x + 10, y: first.y + 10 },
      { type: "down", owner: "merge" },
      { type: "move", x: second.x + 20, y: second.y + 10, steps: 5 },
      { type: "up", owner: "merge" },
    );
  }
  await selectCells();
  const button = page.getByRole("button", {
    name: editor.dictionary.formatting_toolbar.table_cell_merge.tooltip,
    exact: true,
  });
  await expect.element(button).toBeVisible();
  return { button, editor, before, rerender, selectCells };
}

describe("TableCellMergeButton", () => {
  describe("unit", () => {
    it("requires an editable, mergeable selection", async ({
      setupEditor,
      page,
      positionalMouse,
      onTestFinished,
    }) => {
      const { editor, button, rerender, selectCells } =
        await setupSelectedCells({
          setupEditor,
          page,
          positionalMouse,
          onTestFinished,
        });
      rerender({ editable: false });
      await expect.element(button).not.toBeInTheDocument();
      rerender({ editable: true });
      // Toggling contenteditable can clear the browser selection.
      await selectCells();
      await expect.element(button).toBeVisible();
      editor.setTextCursorPosition("table");
      await expect.element(button).not.toBeInTheDocument();
    });
    it("hides when merged cells are disabled", async ({
      setupEditor,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent,
        tables: { splitCells: false },
        props: viewProps,
        children: <TableCellMergeButton />,
      });
      editor.setTextCursorPosition("table");
      await expect
        .element(
          page.getByRole("button", {
            name: editor.dictionary.formatting_toolbar.table_cell_merge.tooltip,
            exact: true,
          }),
        )
        .not.toBeInTheDocument();
    });
  });
  describe("integration", () => {
    it("merges selected cells and preserves other rows", async ({
      setupEditor,
      page,
      positionalMouse,
      onTestFinished,
    }) => {
      const { button, editor, before } = await setupSelectedCells({
        setupEditor,
        page,
        positionalMouse,
        onTestFinished,
      });
      await button.click();

      await expect.element(page.getByRole("cell")).toHaveLength(3);
      await expect
        .element(page.getByRole("cell").first())
        .toHaveAttribute("colspan", "2");
      await expect
        .element(page.getByRole("cell").first())
        .toHaveTextContent("LeftRight");
      expect(editor.document[1]).toEqual(before[1]);
      await expect
        .element(page.getByRole("cell").nth(1))
        .toHaveTextContent("Bottom left");
    });
  });
  describe("axe", () => {
    it("checks the merge action", async ({
      setupEditor,
      page,
      positionalMouse,
      onTestFinished,
      runAxe,
    }) => {
      const { button } = await setupSelectedCells({
        setupEditor,
        page,
        positionalMouse,
        onTestFinished,
      });
      expect((await runAxe(button)).violations).toEqual([]);
    });
  });
  describe("keyboard", () => {
    it.for(["Enter", "Space"])(
      "activates with %s",
      async (
        key,
        { setupEditor, page, positionalMouse, onTestFinished, pressKey },
      ) => {
        const { button } = await setupSelectedCells({
          setupEditor,
          page,
          positionalMouse,
          onTestFinished,
        });
        page
          .getByRole("button", { name: "After editor", exact: true })
          .element()
          .focus();
        await pressKey("Shift+Tab");
        await expect.element(button).toHaveFocus();
        await pressKey(key);
        await expect.element(page.getByRole("cell")).toHaveLength(3);
      },
    );

    it("can receive and release keyboard focus and shows a visible focus ring", async ({
      setupEditor,
      page,
      positionalMouse,
      onTestFinished,
      pressKey,
      captureFocusOutline,
    }) => {
      const { button } = await setupSelectedCells({
        setupEditor,
        page,
        positionalMouse,
        onTestFinished,
      });
      const after = page.getByRole("button", {
        name: "After editor",
        exact: true,
      });
      after.element().focus();
      const compare = captureFocusOutline(button);
      await pressKey("Shift+Tab");
      await expect.element(button).toHaveFocus();
      await compare();
      await pressKey("Tab");
      await expect.element(after).toHaveFocus();
    });
  });
});
