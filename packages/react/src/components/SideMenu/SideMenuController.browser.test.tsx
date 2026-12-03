import { BlockNoteSchema } from "@blocknote/core";
import { SideMenuExtension } from "@blocknote/core/extensions";
import { assert, describe, expect } from "vite-plus/test";
import {
  blockTable,
  TableBlockSchema,
} from "../../../../core/src/blocks/block-table.js";
import { defaultBlockSpecs } from "../../../../core/src/blocks/defaultBlocks.js";
import { createReactBlockSpec } from "../../schema/ReactBlockSpec.js";
import { SideMenuController } from "./SideMenuController.js";

const ReactPanel = createReactBlockSpec(
  { type: "reactPanel", propSchema: {}, content: "none", layoutOnly: true },
  {
    renderFrame: ({ slotRef }) => (
      <section style={{ border: "1px solid gray", padding: 8 }}>
        <div className="panel-label" contentEditable={false}>
          React panel
        </div>
        <div ref={slotRef} />
      </section>
    ),
  },
);

const panelSchema = BlockNoteSchema.create().extend({
  blockSpecs: { reactPanel: ReactPanel() },
});

describe("SideMenuController", () => {
  describe("unit", () => {
    it("mounts its custom menu when requested and unmounts it on dismissal", async ({
      setupEditor,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [
          { id: "target", type: "paragraph", content: "Target" },
        ],
        props: { sideMenu: false },
        children: (
          <SideMenuController sideMenu={() => <button>Custom action</button>} />
        ),
      });
      const extension = editor.getExtension(SideMenuExtension);
      assert(extension);
      const button = page.getByRole("button", {
        name: "Custom action",
        exact: true,
      });
      await expect.element(button).not.toBeInTheDocument();
      extension.store.setState({
        show: true,
        blockId: "target",
        referencePos: new DOMRect(),
      });
      await expect.element(button).toBeVisible();
      extension.hideMenuIfNotFrozen();
      await expect.element(button).not.toBeInTheDocument();
    });

    it("renders its custom menu into the supplied portal", async ({
      setupEditor,
      page,
      onTestFinished,
    }) => {
      const portal = document.createElement("div");
      document.body.append(portal);
      onTestFinished(() => portal.remove());
      const { editor } = await setupEditor({
        props: { sideMenu: false },
        children: (
          <SideMenuController
            portalElement={portal}
            sideMenu={() => <button>Custom action</button>}
          />
        ),
      });
      const extension = editor.getExtension(SideMenuExtension);
      assert(extension);
      extension.store.setState({
        show: true,
        blockId: editor.document[0].id,
        referencePos: new DOMRect(),
      });
      const button = page.getByRole("button", {
        name: "Custom action",
        exact: true,
      });
      await expect.element(button).toBeVisible();
      expect(portal.contains(button.element())).toBe(true);
    });
  });

  describe("integration", () => {
    it("hides the block menu in block-table cells while preserving resizing and simple-table controls", async ({
      setupEditor,
      page,
      positionalMouse,
    }) => {
      const schema = TableBlockSchema.create({
        blockSpecs: {
          ...defaultBlockSpecs,
          blockTable,
        },
      });
      const { editor } = await setupEditor({
        schema,
        tables: { cellBackgroundColor: true },
        initialContent: [
          { type: "paragraph", content: "Outside" },
          {
            id: "block-table",
            type: "blockTable",
            content: {
              type: "blockTableContent",
              columnWidths: [200, 120],
              rows: [
                {
                  cells: [
                    {
                      type: "blockTableCell",
                      content: [
                        {
                          type: "paragraph",
                          content: "Direct cell block",
                          children: [
                            { type: "paragraph", content: "Nested block" },
                          ],
                        },
                      ],
                    },
                    { type: "blockTableCell" },
                  ],
                },
              ],
            },
          },
          {
            id: "simple-table",
            type: "table",
            content: {
              type: "tableContent",
              rows: [{ cells: ["Simple cell"] }],
            },
          },
        ],
      });
      const before = editor.document;
      const addBlock = page.getByRole("button", {
        name: editor.dictionary.side_menu.add_block_label,
        exact: true,
      });
      const blockHandle = page.getByRole("button", {
        name: editor.dictionary.side_menu.drag_handle_label,
        exact: true,
      });
      const direct = page.getByText("Direct cell block", { exact: true });
      const table = editor.domElement?.querySelector<HTMLTableElement>(
        '[data-content-type="blockTable"] table',
      );
      assert(table);
      const rect = table.getBoundingClientRect();
      const sideMenu = editor.getExtension(SideMenuExtension);
      assert(sideMenu);
      function menuTarget() {
        return blockHandle
          .element()
          .querySelector("[data-side-menu-block-id]")
          ?.getAttribute("data-side-menu-block-id");
      }

      await page.getByText("Outside", { exact: true }).hover();
      await expect.element(addBlock).toBeVisible();
      await expect.element(blockHandle).toBeVisible();
      await direct.hover();
      await expect
        .poll(() => document.querySelector(".bn-side-menu"))
        .toBeNull();
      sideMenu.freezeMenu();
      expect(sideMenu.store.state?.show).not.toBe(true);
      sideMenu.unfreezeMenu({ restoreFocus: false });

      const cell = table.rows[0].cells[0];
      const cellRect = cell.getBoundingClientRect();
      await positionalMouse({
        type: "move",
        x: Math.floor(cellRect.right) - 1,
        y: Math.floor(cellRect.top + cellRect.height / 2),
      });
      await expect
        .poll(() => cell.querySelector(".column-resize-handle"))
        .not.toBeNull();
      await expect
        .poll(() => document.querySelector(".bn-side-menu"))
        .toBeNull();

      await positionalMouse({
        type: "move",
        x: Math.floor(rect.left) - 5,
        y: Math.floor(rect.top + rect.height / 2),
      });
      await expect.element(addBlock).toBeVisible();
      await expect.element(blockHandle).toBeVisible();
      await expect.poll(menuTarget).toBe("block-table");
      await page.getByText("Nested block", { exact: true }).hover();
      await expect
        .poll(() => document.querySelector(".bn-side-menu"))
        .toBeNull();

      await page.getByText("Simple cell", { exact: true }).hover();
      await expect.element(blockHandle).toBeVisible();
      await expect.poll(menuTarget).toBe("simple-table");
      await expect
        .poll(
          () => document.querySelectorAll('[data-test="tableHandle"]').length,
        )
        .toBe(2);
      await expect
        .poll(
          () =>
            document.querySelectorAll('[data-test="tableCellHandle"]').length,
        )
        .toBe(1);
      await expect
        .poll(
          () => document.querySelectorAll('[data-test="extendButton"]').length,
        )
        .toBe(2);
      expect(schema.blockSpecs.paragraph.implementation.meta.draggable).toBe(
        true,
      );
      expect(editor.document).toEqual(before);
    });

    it("targets the outer table from the right gutter of an overflowing table", async ({
      setupEditor,
      page,
      positionalMouse,
    }) => {
      const { editor } = await setupEditor({
        schema: TableBlockSchema.create(),
        initialContent: [
          {
            id: "wide-table",
            type: "blockTable",
            content: {
              type: "blockTableContent",
              columnWidths: Array.from({ length: 8 }, () => 100),
              rows: [
                {
                  cells: Array.from({ length: 8 }, (_, index) => ({
                    type: "blockTableCell",
                    content: [
                      { id: `cell-${index}`, content: `Cell ${index}` },
                    ],
                  })),
                },
              ],
            },
          },
        ],
      });
      const editable = editor.domElement;
      assert(editable);
      editable.style.width = "340px";
      const table = editable.querySelector("table");
      assert(table);
      table.style.minWidth = "800px";
      const editorRect = editable.getBoundingClientRect();
      const tableRect = table.getBoundingClientRect();
      expect(tableRect.width).toBeGreaterThan(editorRect.width);

      await positionalMouse({
        type: "move",
        x: Math.floor(editorRect.right) - 3,
        y: Math.floor(tableRect.top + tableRect.height / 2),
      });
      const handle = page.getByRole("button", {
        name: editor.dictionary.side_menu.drag_handle_label,
        exact: true,
      });
      await expect.element(handle).toBeVisible();
      expect(
        handle
          .element()
          .querySelector("[data-side-menu-block-id]")
          ?.getAttribute("data-side-menu-block-id"),
      ).toBe("wide-table");
    });

    it("shows on block hover without stealing editor focus or changing the document", async ({
      setupEditor,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [{ type: "paragraph", content: "Target" }],
      });
      await page.getByRole("textbox").click();
      const before = editor.document;
      await page.getByText("Target", { exact: true }).hover();
      await expect
        .element(
          page.getByRole("button", {
            name: editor.dictionary.side_menu.drag_handle_label,
            exact: true,
          }),
        )
        .toBeVisible();
      await expect.element(page.getByRole("textbox")).toHaveFocus();
      expect(editor.document).toEqual(before);
    });

    it("follows editability changes without exposing stale controls", async ({
      setupEditor,
      page,
    }) => {
      const { editor, rerender } = await setupEditor({
        initialContent: [{ type: "paragraph", content: "Target" }],
        props: { editable: false },
      });
      const handle = page.getByRole("button", {
        name: editor.dictionary.side_menu.drag_handle_label,
        exact: true,
      });
      const before = editor.document;
      await page.getByText("Target", { exact: true }).hover();
      await expect.element(handle).not.toBeInTheDocument();
      rerender({ editable: true });
      await page.getByRole("textbox").click();
      await page.getByText("Target", { exact: true }).hover();
      await expect.element(handle).toBeVisible();
      rerender({ editable: false });
      await expect.element(handle).not.toBeInTheDocument();
      await page.getByText("Target", { exact: true }).hover();
      await expect.element(handle).not.toBeInTheDocument();
      expect(editor.document).toEqual(before);
    });

    // These cases need the native gesture that starts from the hovered row's handle.
    describe("dragging React layout blocks", () => {
      it.for([
        { row: "the layout frame", selector: ".panel-label" },
        { row: "a child inside the frame", selector: '[data-id="child"]' },
      ])(
        "starts a drag from $row",
        async ({ selector }, { setupEditor, blockDrag }) => {
          const { editor } = await setupEditor({
            schema: panelSchema,
            initialContent: [
              {
                id: "panel",
                type: "reactPanel",
                children: [
                  {
                    id: "child",
                    type: "paragraph",
                    content: "Inside the panel",
                  },
                ],
              },
            ],
          });
          const row = editor.domElement!.querySelector(selector)!;
          const drag = await blockDrag.start(row);
          const preview = document.querySelector(".bn-drag-preview")!;
          expect(preview.textContent).toContain("Inside the panel");
          expect(preview.textContent?.includes("React panel")).toBe(
            selector === ".panel-label",
          );
          expect(preview.getBoundingClientRect().height).toBeGreaterThan(0);
          await drag.drop(row, true);
        },
      );
    });
  });
});
