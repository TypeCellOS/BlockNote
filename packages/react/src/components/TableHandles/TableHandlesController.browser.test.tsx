import {
  schema,
  tableDocument,
  tableTypes,
  viewProps,
} from "./tableFixtures.js";

import { TableHandlesExtension } from "@blocknote/core/extensions";
import { assert, describe, expect } from "vite-plus/test";
import type { BrowserContext } from "../../../../../tests/src/fixtures/editor.js";
import { TableHandlesController } from "./TableHandlesController.js";
import type { TableHandleProps } from "./TableHandleProps.js";
import type { ExtendButtonProps } from "./ExtendButton/ExtendButtonProps.js";
import { TableHandle } from "./TableHandle.js";

function Handle({ orientation }: TableHandleProps) {
  return (
    <TableHandle orientation={orientation}>Open {orientation}</TableHandle>
  );
}
function Cell() {
  return <button>Cell</button>;
}
function Extend({ orientation }: ExtendButtonProps) {
  return <button>{orientation}</button>;
}
function controller(portalElement?: HTMLElement) {
  return (
    <TableHandlesController
      portalElement={portalElement}
      tableHandle={Handle}
      tableCellHandle={Cell}
      extendButton={Extend}
    />
  );
}
describe("TableHandlesController", () => {
  describe.each(tableTypes)("%s", (type) => {
    const initialContent = tableDocument(type);
    async function mount(setupEditor: BrowserContext["setupEditor"]) {
      return setupEditor({
        schema,
        initialContent,
        props: viewProps,
        children: controller(),
      });
    }

    describe("unit", () => {
      it("composes the row, column, cell and edge controls according to the current target", async ({
        setupEditor,
        page,
      }) => {
        const { editor } = await mount(setupEditor);
        await expect.element(page.getByRole("button")).toHaveLength(0);
        await page.getByRole("cell", { name: "A", exact: true }).hover();
        await expect
          .element(page.getByRole("button", { name: "Open row", exact: true }))
          .toBeVisible();
        await expect
          .element(
            page.getByRole("button", { name: "Open column", exact: true }),
          )
          .toBeVisible();
        await expect
          .element(page.getByRole("button", { name: "Cell", exact: true }))
          .toBeVisible();
        await expect
          .element(page.getByRole("button", { name: /addOrRemove/ }))
          .not.toBeInTheDocument();
        await page.getByRole("cell", { name: "D", exact: true }).hover();
        await expect
          .element(
            page.getByRole("button", {
              name: "addOrRemoveRows",
              exact: true,
            }),
          )
          .toBeVisible();
        await expect
          .element(
            page.getByRole("button", {
              name: "addOrRemoveColumns",
              exact: true,
            }),
          )
          .toBeVisible();
        editor.getExtension(TableHandlesExtension)?.dismissHandles();
        await expect.element(page.getByRole("button")).toHaveLength(0);
      });

      it("hides and restores sibling controls when a custom row handle toggles its menu", async ({
        setupEditor,
        page,
      }) => {
        await mount(setupEditor);
        await page.getByRole("cell", { name: "D", exact: true }).hover();
        await page
          .getByRole("button", { name: "Open row", exact: true })
          .click();
        await expect.element(page.getByRole("menu")).toBeVisible();
        await expect.element(page.getByRole("button")).toHaveLength(1);
        await page.getByRole("button", { name: "Open row" }).click();
        await expect.element(page.getByRole("button")).toHaveLength(5);
      });

      it("renders all controls in the supplied portal", async ({
        setupEditor,
        page,
        onTestFinished,
      }) => {
        const portal = document.createElement("div");
        document.body.append(portal);
        onTestFinished(() => portal.remove());
        await setupEditor({
          schema,
          initialContent,
          props: viewProps,
          children: controller(portal),
        });
        await page.getByRole("cell", { name: "D", exact: true }).hover();
        await expect.element(page.getByRole("button")).toHaveLength(5);
        for (const button of page.getByRole("button").elements()) {
          expect(portal.contains(button)).toBe(true);
        }
      });
    });
    describe("integration", () => {
      it("shows on cell hover without moving editor focus or modifying the document", async ({
        setupEditor,
        page,
      }) => {
        const { editor } = await mount(setupEditor);
        editor.focus();
        const before = editor.document;
        await page.getByRole("cell", { name: "A", exact: true }).hover();
        await expect
          .element(page.getByRole("button", { name: "Open row", exact: true }))
          .toBeVisible();
        await expect.element(page.getByRole("textbox")).toHaveFocus();
        expect(editor.document).toEqual(before);
        await page.getByText("Outside", { exact: true }).hover();
        await expect.element(page.getByRole("button")).toHaveLength(0);
      });

      it("follows read-only to editable transitions without leaving stale handles", async ({
        setupEditor,
        page,
      }) => {
        const { rerender } = await setupEditor({
          schema,
          initialContent,
          props: { ...viewProps, editable: false },
          children: controller(),
        });
        await page.getByRole("cell", { name: "A", exact: true }).hover();
        await expect.element(page.getByRole("button")).toHaveLength(0);
        rerender({ editable: true });
        await page.getByRole("cell", { name: "D", exact: true }).hover();
        await expect
          .element(page.getByRole("button", { name: "Open row", exact: true }))
          .toBeVisible();
        rerender({ editable: false });
        await expect.element(page.getByRole("button")).toHaveLength(0);
      });

      it("hides controls when their scroll container moves", async ({
        setupEditor,
        page,
      }) => {
        const { rootNode } = await setupEditor({
          schema,
          initialContent,
          props: viewProps,
          children: controller(),
          outside: ({ children }) => (
            <div
              data-testid="scroller"
              style={{ height: 150, overflow: "auto" }}
            >
              <div style={{ minHeight: 500 }}>{children}</div>
            </div>
          ),
        });
        await page.getByRole("cell", { name: "A", exact: true }).hover();
        await expect
          .element(page.getByRole("button", { name: "Open row", exact: true }))
          .toBeVisible();
        const scroller = rootNode.querySelector<HTMLElement>(
          '[data-testid="scroller"]',
        );
        assert(scroller);
        scroller.scrollTop = 30;
        await expect.element(page.getByRole("button")).toHaveLength(0);
      });

      it("keeps only the active handle visible while its real menu is open", async ({
        setupEditor,
        page,
        pressKey,
      }) => {
        const { editor } = await setupEditor({
          schema,
          initialContent,
          props: viewProps,
          tables: {
            splitCells: true,
            cellTextColor: true,
            cellBackgroundColor: true,
          },
          children: <TableHandlesController />,
        });
        await page.getByRole("cell", { name: "D", exact: true }).hover();
        await expect.element(page.getByRole("button")).toHaveLength(5);
        const row = document.querySelector<HTMLElement>(
          '.bn-table-handle:not([style*="rotate"])',
        );
        assert(row);
        await page.elementLocator(row).click();
        await expect.element(page.getByRole("menu")).toBeVisible();
        await expect
          .poll(() => document.querySelectorAll(".bn-table-handle").length)
          .toBe(1);
        await expect
          .poll(() => document.querySelector(".bn-table-cell-handle"))
          .toBeNull();
        await expect
          .poll(() => document.querySelector(".bn-extend-button"))
          .toBeNull();
        editor.getExtension(TableHandlesExtension)?.dismissHandles();
        await expect.element(page.getByRole("menu")).toBeVisible();
        await pressKey("Escape");
        await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
        await page.getByRole("cell", { name: "A", exact: true }).hover();
        await expect.element(page.getByRole("button")).toHaveLength(3);
      });
    });
  });
});
