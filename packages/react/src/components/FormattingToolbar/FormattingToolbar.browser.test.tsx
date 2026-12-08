import { BlockNoteSchema } from "@blocknote/core";
import { NodeSelection } from "@tiptap/pm/state";
import { assert, describe, expect } from "vite-plus/test";
import { getNodeById } from "../../../../core/src/api/nodeUtil.js";
import {
  blockTable,
  TableBlockSchema,
} from "../../../../core/src/blocks/block-table.js";
import { defaultBlockSpecs } from "../../../../core/src/blocks/defaultBlocks.js";
import { FormattingToolbar } from "./FormattingToolbar.js";

describe("FormattingToolbar", () => {
  describe("unit", () => {
    it("allows custom children instead of default controls", async ({
      setupEditor,
      page,
    }) => {
      await setupEditor({
        props: { formattingToolbar: false },
        children: (
          <FormattingToolbar>
            <button>Custom action</button>
          </FormattingToolbar>
        ),
      });

      const toolbar = page.getByRole("toolbar");
      await expect.element(toolbar.getByRole("button")).toHaveLength(1);
      await expect
        .element(
          toolbar.getByRole("button", { name: "Custom action", exact: true }),
        )
        .toBeVisible();
    });

    it("passes custom block-type choices to its select", async ({
      setupEditor,
      page,
    }) => {
      const { editor } = await setupEditor({
        props: { formattingToolbar: false },
        children: ({ editor }) => (
          <FormattingToolbar
            blockTypeSelectItems={[
              {
                name: editor.dictionary.slash_menu.paragraph.title,
                type: "paragraph",
                icon: () => null,
              },
            ]}
          />
        ),
      });

      await page
        .getByRole("toolbar")
        .getByRole("button", {
          name: editor.dictionary.slash_menu.paragraph.title,
          exact: true,
        })
        .click();

      const menu = page.getByRole("menu");
      await expect.element(menu.getByRole("menuitem")).toHaveLength(1);
      await expect
        .element(
          menu.getByRole("menuitem", {
            name: editor.dictionary.slash_menu.paragraph.title,
            exact: true,
          }),
        )
        .toBeVisible();
    });
  });

  describe("integration", () => {
    it("hides the toolbar when the editor becomes read-only with text selected", async ({
      setupEditor,
      selectText,
      page,
    }) => {
      const { editor, rerender } = await setupEditor({
        initialContent: [{ type: "paragraph", content: "Selected text" }],
      });
      editor.focus();
      selectText(editor, "Selected text");
      const toolbar = page.getByRole("toolbar");
      await expect.element(toolbar).toBeVisible();

      rerender({ editable: false });

      await expect.element(toolbar).not.toBeInTheDocument();
    });

    it.for([
      { id: "simple", splitCells: true },
      { id: "rich", splitCells: true },
      { id: "rich", splitCells: false },
    ] as const)(
      "offers Merge for a $id rectangle according to splitCells=$splitCells",
      async ({ id, splitCells }, { setupEditor, page, positionalMouse }) => {
        const { editor, rootNode } = await setupEditor({
          schema: BlockNoteSchema.create({
            blockSpecs: { ...defaultBlockSpecs, blockTable },
          }),
          tables: { splitCells },
          props: { sideMenu: false, tableHandles: false },
          initialContent: [
            {
              id: "simple",
              type: "table",
              content: {
                type: "tableContent",
                rows: [{ cells: ["First", "Second"] }],
              },
            },
            {
              id: "rich",
              type: "blockTable",
              content: {
                type: "blockTableContent",
                rows: [
                  {
                    cells: [
                      {
                        type: "blockTableCell",
                        content: [{ id: "first", content: "First" }],
                      },
                      {
                        type: "blockTableCell",
                        content: [
                          { id: "second", content: "Second" },
                          {
                            id: "code",
                            type: "codeBlock",
                            content: "Code",
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            },
          ],
        });
        const otherId = id === "simple" ? "rich" : "simple";
        const otherTable = editor.getBlock(otherId);
        const [left, right] = Array.from(
          rootNode.querySelectorAll(`[data-id="${id}"] td`),
          (cell) => cell.getBoundingClientRect(),
        );
        const merge = page.getByRole("button", {
          name: editor.dictionary.formatting_toolbar.table_cell_merge.tooltip,
          exact: true,
        });
        await expect.element(merge).not.toBeInTheDocument();

        await positionalMouse(
          { type: "move", x: left.left + 20, y: left.top + 10 },
          { type: "down" },
          { type: "move", x: right.left + 20, y: right.top + 10, steps: 8 },
          { type: "up" },
        );
        await expect.element(page.getByRole("toolbar")).toBeVisible();
        if (!splitCells) {
          await expect.element(merge).not.toBeInTheDocument();
          return;
        }
        await merge.click();

        const cells = rootNode.querySelectorAll(`[data-id="${id}"] td`);
        expect(cells).toHaveLength(1);
        expect(cells[0].getAttribute("colspan")).toBe("2");
        await expect.element(merge).not.toBeInTheDocument();
        expect(editor.getBlock(otherId)).toEqual(otherTable);
        if (id === "rich") {
          const table = editor.getBlock(id);
          assert(table?.type === "blockTable");
          expect(
            table.content.rows[0].cells[0].content.map((block) => block.id),
          ).toEqual(["first", "second", "code"]);
        }
      },
    );

    it("hides the toolbar for an ordinary text selection inside a code block", async ({
      setupEditor,
      selectText,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [
          { type: "paragraph", content: "Ordinary text" },
          { type: "codeBlock", content: "Code text" },
        ],
      });
      editor.focus();
      const toolbar = page.getByRole("toolbar");
      selectText(editor, "Ordinary text");
      await expect.element(toolbar).toBeVisible();
      selectText(editor, "Code text");
      await expect.element(toolbar).not.toBeInTheDocument();
    });

    it("toggles inline code on and off from the default toolbar", async ({
      setupEditor,
      selectText,
      compareDocuments,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [
          { id: "format", type: "paragraph", content: "Use fetch here" },
        ],
      });
      const before = editor.document;
      selectText(editor, "fetch");

      const button = page.getByRole("toolbar").getByRole("button", {
        name: editor.dictionary.formatting_toolbar.code.tooltip,
        exact: true,
      });
      await expect.element(button).toBeVisible();
      await button.click();

      await expect.element(button).toHaveAttribute("aria-pressed", "true");
      expect(compareDocuments(before, editor.document)).toMatchInlineSnapshot(`
        "BEFORE:
        <block-format path="0" type="paragraph">Use fetch here</block-format>

        AFTER:
        <block-format path="0" type="paragraph">Use <text code=true>fetch</text> here</block-format>"
      `);

      await button.click();

      await expect.element(button).toHaveAttribute("aria-pressed", "false");
      expect(editor.document).toEqual(before);
    });

    it("preserves the editor selection while keyboard focus moves through the toolbar", async ({
      setupEditor,
      selectText,
      pressKey,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [
          { type: "paragraph", content: "Before selected text after" },
        ],
      });
      await page.getByRole("textbox").click();
      selectText(editor, "selected text");
      const toolbar = page.getByRole("toolbar");
      const documentBefore = editor.document;

      await pressKey("Tab");

      await expect
        .element(
          toolbar.getByRole("button", {
            name: editor.dictionary.slash_menu.paragraph.title,
            exact: true,
          }),
        )
        .toHaveFocus();
      expect(editor.getSelectedText()).toBe("selected text");

      await pressKey("Tab");

      await expect
        .element(
          toolbar.getByRole("button", {
            name: editor.dictionary.formatting_toolbar.bold.tooltip,
            exact: true,
          }),
        )
        .toHaveFocus();
      expect(editor.getSelectedText()).toBe("selected text");
      expect(editor.document).toEqual(documentBefore);
    });

    it.for([
      { key: "Tab", selectionKind: "text" },
      { key: "Shift+Tab", selectionKind: "text" },
      { key: "Tab", selectionKind: "divider" },
    ])(
      "lets the browser handle $key from a block-cell $selectionKind selection while the toolbar is open",
      async (
        { key, selectionKind },
        { setupEditor, selectText, pressKey, page },
      ) => {
        const { editor, rootNode } = await setupEditor({
          schema: TableBlockSchema.create(),
          props: { sideMenu: false, tableHandles: false },
          outside: ({ children }) => (
            <>
              <button type="button">Before editor</button>
              {children}
              <button type="button">After editor</button>
            </>
          ),
          initialContent: [
            {
              type: "blockTable",
              content: {
                type: "blockTableContent",
                rows: [
                  {
                    cells: [
                      {
                        type: "blockTableCell",
                        content: [{ id: "first", content: "First cell" }],
                      },
                      {
                        type: "blockTableCell",
                        content:
                          selectionKind === "divider"
                            ? [{ id: "divider", type: "divider" }]
                            : [{ content: "Selected text" }],
                      },
                      {
                        type: "blockTableCell",
                        content: [{ id: "next", content: "Next cell" }],
                      },
                    ],
                  },
                ],
              },
            },
          ],
        });
        editor.focus();
        if (selectionKind === "divider") {
          editor.transact((tr) => {
            const divider = getNodeById("divider", tr.doc);
            assert(divider);
            tr.setSelection(
              NodeSelection.create(tr.doc, divider.posBeforeNode + 1),
            );
          });
        } else {
          selectText(editor, "Selected text");
        }
        const selection = editor.transact((tr) => tr.selection);
        const toolbarButton = page.getByRole("toolbar").getByRole("button", {
          name: editor.dictionary.slash_menu.paragraph.title,
          exact: true,
        });
        if (selectionKind === "divider") {
          assert(selection instanceof NodeSelection);
          expect(selection.node.type.name).toBe("divider");
          await expect
            .poll(
              () =>
                rootNode.querySelector(".bn-formatting-toolbar")
                  ?.childElementCount,
            )
            .toBe(0);
        } else {
          await expect.element(toolbarButton).toBeVisible();
        }
        const before = editor.document;

        await pressKey(key);

        const target =
          selectionKind === "divider"
            ? page.getByRole("button", { name: "After editor" })
            : key === "Tab"
              ? toolbarButton
              : page.getByRole("button", { name: "Before editor" });
        await expect.element(target).toHaveFocus();
        expect(editor.transact((tr) => tr.selection.eq(selection))).toBe(true);
        expect(editor.document).toEqual(before);
      },
    );
  });

  describe("aria", () => {
    it("exposes its custom controls as a toolbar", async ({
      setupEditor,
      page,
    }) => {
      await setupEditor({
        props: { formattingToolbar: false },
        children: (
          <FormattingToolbar>
            <button>Custom action</button>
          </FormattingToolbar>
        ),
      });

      await expect.element(page.getByRole("toolbar"))
        .toMatchAriaInlineSnapshot(`
        - toolbar:
          - button "Custom action"
      `);
    });
  });

  describe("axe", () => {
    it("has no automated accessibility violations with the default controls", async ({
      setupEditor,
      selectText,
      page,
      runAxe,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [{ type: "paragraph", content: "Selected text" }],
      });
      selectText(editor, "Selected text");
      await expect.element(page.getByRole("toolbar")).toBeVisible();

      const { violations } = await runAxe(page.getByRole("toolbar"));
      expect(violations).toEqual([]);
    });
  });

  describe("keyboard", () => {
    it("tabs forward through the default controls for Parent and allows leaving", async ({
      setupEditor,
      selectText,
      focusUntil,
      readAriaSnapshot,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [
          {
            type: "paragraph",
            content: "Parent",
            children: [{ type: "paragraph", content: "Child" }],
          },
          { type: "paragraph", content: "Sibling" },
        ],
        props: { formattingToolbar: false },
        children: <FormattingToolbar />,
      });
      await page.getByRole("textbox").click();
      selectText(editor, "Parent");
      const toolbar = page.getByRole("toolbar");
      await expect.element(toolbar).toBeVisible();
      // Record each control's accessible tree in keyboard focus order,
      // so the snapshot detects skipped controls or changes in tab order.
      const sequence: string[] = [];

      await focusUntil(async (active) => {
        if (!toolbar.element().contains(active.element())) {
          return true;
        }
        await expect.element(active).toBeEnabled();
        sequence.push(readAriaSnapshot(active));
        return false;
      });

      expect(sequence).toMatchInlineSnapshot(`
        [
          "- button "Paragraph":
          - img
          - text: Paragraph",
          "- button "Bold":
          - img",
          "- button "Italic":
          - img",
          "- button "Underline":
          - img",
          "- button "Strike":
          - img",
          "- button "Code":
          - img",
          "- button "Align text left" [pressed]:
          - img",
          "- button "Align text center":
          - img",
          "- button "Align text right":
          - img",
          "- button "Colors": A",
          "- button "Create link":
          - img",
        ]
      `);
      expect(toolbar.element().contains(document.activeElement)).toBe(false);
    });

    it("tabs forward through the default controls for Child and allows leaving", async ({
      setupEditor,
      selectText,
      focusUntil,
      readAriaSnapshot,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [
          {
            type: "paragraph",
            content: "Parent",
            children: [{ type: "paragraph", content: "Child" }],
          },
          { type: "paragraph", content: "Sibling" },
        ],
        props: { formattingToolbar: false },
        children: <FormattingToolbar />,
      });
      await page.getByRole("textbox").click();
      selectText(editor, "Child");
      const toolbar = page.getByRole("toolbar");
      await expect.element(toolbar).toBeVisible();
      // Record each control's accessible tree in keyboard focus order,
      // so the snapshot detects skipped controls or changes in tab order.
      const sequence: string[] = [];

      await focusUntil(async (active) => {
        if (!toolbar.element().contains(active.element())) {
          return true;
        }
        await expect.element(active).toBeEnabled();
        sequence.push(readAriaSnapshot(active));
        return false;
      });

      expect(sequence).toMatchInlineSnapshot(`
        [
          "- button "Paragraph":
          - img
          - text: Paragraph",
          "- button "Bold":
          - img",
          "- button "Italic":
          - img",
          "- button "Underline":
          - img",
          "- button "Strike":
          - img",
          "- button "Code":
          - img",
          "- button "Align text left" [pressed]:
          - img",
          "- button "Align text center":
          - img",
          "- button "Align text right":
          - img",
          "- button "Colors": A",
          "- button "Unnest block":
          - img",
          "- button "Create link":
          - img",
        ]
      `);
      expect(toolbar.element().contains(document.activeElement)).toBe(false);
    });

    it("tabs forward through the default controls for Sibling and allows leaving", async ({
      setupEditor,
      selectText,
      focusUntil,
      readAriaSnapshot,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [
          {
            type: "paragraph",
            content: "Parent",
            children: [{ type: "paragraph", content: "Child" }],
          },
          { type: "paragraph", content: "Sibling" },
        ],
        props: { formattingToolbar: false },
        children: <FormattingToolbar />,
      });
      await page.getByRole("textbox").click();
      selectText(editor, "Sibling");
      const toolbar = page.getByRole("toolbar");
      await expect.element(toolbar).toBeVisible();
      // Record each control's accessible tree in keyboard focus order,
      // so the snapshot detects skipped controls or changes in tab order.
      const sequence: string[] = [];

      await focusUntil(async (active) => {
        if (!toolbar.element().contains(active.element())) {
          return true;
        }
        await expect.element(active).toBeEnabled();
        sequence.push(readAriaSnapshot(active));
        return false;
      });

      expect(sequence).toMatchInlineSnapshot(`
        [
          "- button "Paragraph":
          - img
          - text: Paragraph",
          "- button "Bold":
          - img",
          "- button "Italic":
          - img",
          "- button "Underline":
          - img",
          "- button "Strike":
          - img",
          "- button "Code":
          - img",
          "- button "Align text left" [pressed]:
          - img",
          "- button "Align text center":
          - img",
          "- button "Align text right":
          - img",
          "- button "Colors": A",
          "- button "Nest block":
          - img",
          "- button "Create link":
          - img",
        ]
      `);
      expect(toolbar.element().contains(document.activeElement)).toBe(false);
    });

    it("tabs backward through the default controls for Parent and allows leaving", async ({
      setupEditor,
      selectText,
      focusUntil,
      readAriaSnapshot,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [
          {
            type: "paragraph",
            content: "Parent",
            children: [{ type: "paragraph", content: "Child" }],
          },
          { type: "paragraph", content: "Sibling" },
        ],
        props: { formattingToolbar: false },
        children: <FormattingToolbar />,
      });
      selectText(editor, "Parent");
      const toolbar = page.getByRole("toolbar");
      const lastControl = toolbar.getByRole("button", {
        name: editor.dictionary.formatting_toolbar.link.tooltip,
        exact: true,
      });
      await expect.element(lastControl).toBeVisible();
      lastControl.element().focus();
      // Record each control's accessible tree in keyboard focus order,
      // so the snapshot detects skipped controls or changes in tab order.
      const sequence = [readAriaSnapshot(lastControl)];

      await focusUntil(async (active) => {
        if (!toolbar.element().contains(active.element())) {
          return true;
        }
        await expect.element(active).toBeEnabled();
        sequence.push(readAriaSnapshot(active));
        return false;
      }, "backward");

      expect(sequence).toMatchInlineSnapshot(`
        [
          "- button "Create link":
          - img",
          "- button "Colors": A",
          "- button "Align text right":
          - img",
          "- button "Align text center":
          - img",
          "- button "Align text left" [pressed]:
          - img",
          "- button "Code":
          - img",
          "- button "Strike":
          - img",
          "- button "Underline":
          - img",
          "- button "Italic":
          - img",
          "- button "Bold":
          - img",
          "- button "Paragraph":
          - img
          - text: Paragraph",
        ]
      `);
      expect(toolbar.element().contains(document.activeElement)).toBe(false);
    });

    it("tabs backward through the default controls for Child and allows leaving", async ({
      setupEditor,
      selectText,
      focusUntil,
      readAriaSnapshot,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [
          {
            type: "paragraph",
            content: "Parent",
            children: [{ type: "paragraph", content: "Child" }],
          },
          { type: "paragraph", content: "Sibling" },
        ],
        props: { formattingToolbar: false },
        children: <FormattingToolbar />,
      });
      selectText(editor, "Child");
      const toolbar = page.getByRole("toolbar");
      const lastControl = toolbar.getByRole("button", {
        name: editor.dictionary.formatting_toolbar.link.tooltip,
        exact: true,
      });
      await expect.element(lastControl).toBeVisible();
      lastControl.element().focus();
      // Record each control's accessible tree in keyboard focus order,
      // so the snapshot detects skipped controls or changes in tab order.
      const sequence = [readAriaSnapshot(lastControl)];

      await focusUntil(async (active) => {
        if (!toolbar.element().contains(active.element())) {
          return true;
        }
        await expect.element(active).toBeEnabled();
        sequence.push(readAriaSnapshot(active));
        return false;
      }, "backward");

      expect(sequence).toMatchInlineSnapshot(`
        [
          "- button "Create link":
          - img",
          "- button "Unnest block":
          - img",
          "- button "Colors": A",
          "- button "Align text right":
          - img",
          "- button "Align text center":
          - img",
          "- button "Align text left" [pressed]:
          - img",
          "- button "Code":
          - img",
          "- button "Strike":
          - img",
          "- button "Underline":
          - img",
          "- button "Italic":
          - img",
          "- button "Bold":
          - img",
          "- button "Paragraph":
          - img
          - text: Paragraph",
        ]
      `);
      expect(toolbar.element().contains(document.activeElement)).toBe(false);
    });

    it("tabs backward through the default controls for Sibling and allows leaving", async ({
      setupEditor,
      selectText,
      focusUntil,
      readAriaSnapshot,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [
          {
            type: "paragraph",
            content: "Parent",
            children: [{ type: "paragraph", content: "Child" }],
          },
          { type: "paragraph", content: "Sibling" },
        ],
        props: { formattingToolbar: false },
        children: <FormattingToolbar />,
      });
      selectText(editor, "Sibling");
      const toolbar = page.getByRole("toolbar");
      const lastControl = toolbar.getByRole("button", {
        name: editor.dictionary.formatting_toolbar.link.tooltip,
        exact: true,
      });
      await expect.element(lastControl).toBeVisible();
      lastControl.element().focus();
      // Record each control's accessible tree in keyboard focus order,
      // so the snapshot detects skipped controls or changes in tab order.
      const sequence = [readAriaSnapshot(lastControl)];

      await focusUntil(async (active) => {
        if (!toolbar.element().contains(active.element())) {
          return true;
        }
        await expect.element(active).toBeEnabled();
        sequence.push(readAriaSnapshot(active));
        return false;
      }, "backward");

      expect(sequence).toMatchInlineSnapshot(`
        [
          "- button "Create link":
          - img",
          "- button "Nest block":
          - img",
          "- button "Colors": A",
          "- button "Align text right":
          - img",
          "- button "Align text center":
          - img",
          "- button "Align text left" [pressed]:
          - img",
          "- button "Code":
          - img",
          "- button "Strike":
          - img",
          "- button "Underline":
          - img",
          "- button "Italic":
          - img",
          "- button "Bold":
          - img",
          "- button "Paragraph":
          - img
          - text: Paragraph",
        ]
      `);
      expect(toolbar.element().contains(document.activeElement)).toBe(false);
    });
  });
});
