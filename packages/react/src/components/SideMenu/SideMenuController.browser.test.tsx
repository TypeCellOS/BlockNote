import { BlockNoteSchema } from "@blocknote/core";
import { SideMenuExtension } from "@blocknote/core/extensions";
import { useState } from "react";
import { assert, describe, expect } from "vite-plus/test";
import { blockTable } from "../../../../core/src/blocks/block-table.js";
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
      const schema = BlockNoteSchema.create().extend({
        blockSpecs: { blockTable },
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
      const editable = editor.domElement;
      assert(editable);
      const table = editable.querySelector<HTMLTableElement>(
        '[data-content-type="blockTable"] table',
      );
      assert(table);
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

      const rect = table.getBoundingClientRect();
      await positionalMouse({
        type: "move",
        x: Math.floor((editable.getBoundingClientRect().left + rect.left) / 2),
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
        schema: BlockNoteSchema.create()
          .except({ blockSpecs: ["table"] })
          .extend({ blockSpecs: { blockTable } }),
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

    it("keeps a backwards text selection in the bottom block when dragged over the side menu", async ({
      setupEditor,
      page,
      positionalMouse,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [
          { type: "paragraph", content: "Top marker" },
          ...Array.from({ length: 45 }, () => ({ type: "paragraph" as const })),
          { type: "paragraph", content: "Bottom marker" },
        ],
      });
      const bottom = page.getByText("Bottom marker", { exact: true });
      bottom.element().scrollIntoView({ block: "center" });
      await bottom.hover();
      const handle = page.getByRole("button", {
        name: editor.dictionary.side_menu.drag_handle_label,
        exact: true,
      });
      await expect.element(handle).toBeVisible();
      const before = window.scrollY;
      expect(before).toBeGreaterThan(0);
      const range = document.createRange();
      range.selectNodeContents(bottom.element());
      const text = range.getBoundingClientRect();
      const gutter = handle.element().getBoundingClientRect();
      const y = text.top + text.height / 2;

      await positionalMouse(
        { type: "move", x: text.right - 1, y },
        { type: "down" },
        { type: "move", x: gutter.left + gutter.width / 2, y, steps: 25 },
        { type: "up" },
      );

      await expect.poll(() => editor.getSelectedText()).toBe("Bottom marker");
      expect(window.scrollY).toBe(before);
      expect(
        handle
          .element()
          .contains(
            document.elementFromPoint(gutter.left + gutter.width / 2, y),
          ),
      ).toBe(true);
    });

    it.for([
      { initial: "none", next: "auto" },
      { initial: "auto", next: "none" },
    ] as const)(
      "preserves a pointer-events change from $initial to $next during selection",
      async ({ initial, next }, { setupEditor, page, positionalMouse }) => {
        let updatePointerEvents: ((value: "none" | "auto") => void) | undefined;
        function CustomController() {
          const [pointerEvents, setPointerEvents] = useState<"none" | "auto">(
            initial,
          );
          updatePointerEvents = setPointerEvents;
          return (
            <SideMenuController
              sideMenu={() => <button>Custom action</button>}
              floatingUIOptions={{
                elementProps: {
                  className: "custom-floating-menu",
                  style: { pointerEvents },
                },
              }}
            />
          );
        }
        await setupEditor({
          initialContent: [{ type: "paragraph", content: "Target" }],
          props: { sideMenu: false },
          children: <CustomController />,
        });
        const target = page.getByText("Target", { exact: true });
        await target.hover();
        await expect
          .element(page.getByRole("button", { name: "Custom action" }))
          .toBeVisible();
        const menu = document.querySelector<HTMLElement>(
          ".custom-floating-menu",
        );
        assert(menu);
        assert(updatePointerEvents);
        expect(getComputedStyle(menu).pointerEvents).toBe(initial);

        await positionalMouse({ type: "down" });
        let whileHeld: string;
        try {
          updatePointerEvents(next);
          await expect.poll(() => menu.style.pointerEvents).toBe(next);
          whileHeld = getComputedStyle(menu).pointerEvents;
        } finally {
          await positionalMouse({ type: "up" });
        }
        expect(menu.style.pointerEvents).toBe(next);
        expect(getComputedStyle(menu).pointerEvents).toBe(next);
        expect(whileHeld).toBe("none");
      },
    );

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
