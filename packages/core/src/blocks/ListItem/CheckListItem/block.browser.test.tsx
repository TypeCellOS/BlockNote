import type { PartialBlock } from "@blocknote/core";
import { describe, expect } from "vite-plus/test";

const props = {
  formattingToolbar: false,
  linkToolbar: false,
  slashMenu: false,
  sideMenu: false,
  filePanel: false,
  tableHandles: false,
  emojiPicker: false,
  comments: false,
};
function checklist(checked = false): PartialBlock[] {
  return [
    { id: "task", type: "checkListItem", props: { checked }, content: "Task" },
  ];
}

describe("CheckListItem", () => {
  describe("unit", () => {
    it.for([false, true])(
      "renders checked=%s from block props",
      async (checked, { setupEditor, page }) => {
        await setupEditor({ initialContent: checklist(checked), props });
        await expect.element(page.getByRole("checkbox")).toBeVisible();
        if (checked) {
          await expect.element(page.getByRole("checkbox")).toBeChecked();
        } else {
          await expect.element(page.getByRole("checkbox")).not.toBeChecked();
        }
      },
    );
    it("updates disabled state as editability changes", async ({
      setupEditor,
      page,
    }) => {
      const { rerender } = await setupEditor({
        initialContent: checklist(),
        props: { ...props, editable: false },
      });
      const checkbox = page.getByRole("checkbox");
      await expect.element(checkbox).toBeDisabled();
      rerender({ editable: true });
      await expect.element(checkbox).toBeEnabled();
      rerender({ editable: false });
      await expect.element(checkbox).toBeDisabled();
    });
    it("reflects updates to checked state and completed-text styling", async ({
      setupEditor,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent: checklist(),
        props,
      });
      const checkbox = page.getByRole("checkbox");
      const text = page.getByText("Task", { exact: true });
      for (const checked of [true, false]) {
        editor.updateBlock("task", { props: { checked } });
        if (checked) {
          await expect.element(checkbox).toBeChecked();
        } else {
          await expect.element(checkbox).not.toBeChecked();
        }
        await expect
          .poll(() => getComputedStyle(text.element()).textDecorationLine)
          .toBe(checked ? "line-through" : "none");
      }
    });
  });
  describe("integration", () => {
    it("toggles only the target's checked prop, preserving text, children and surrounding blocks", async ({
      setupEditor,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [
          { id: "before", type: "paragraph", content: "Before" },
          {
            id: "task",
            type: "checkListItem",
            content: [{ type: "text", text: "Task", styles: { bold: true } }],
            children: [
              {
                id: "child",
                type: "checkListItem",
                props: { checked: true },
                content: "Child",
              },
            ],
          },
          { id: "after", type: "paragraph", content: "After" },
        ],
        props,
      });
      const before = editor.document;
      const checkbox = page.getByRole("checkbox").first();
      for (const checked of [true, false]) {
        await checkbox.click();
        expect(editor.document).toEqual(
          before.map((block) =>
            block.id === "task"
              ? { ...block, props: { ...block.props, checked } }
              : block,
          ),
        );
        if (checked) {
          await expect.element(checkbox).toBeChecked();
        } else {
          await expect.element(checkbox).not.toBeChecked();
        }
      }
    });
    it("does not mutate the document when a read-only checkbox is activated", async ({
      setupEditor,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent: checklist(),
        props: { ...props, editable: false },
      });
      const before = editor.document;
      const checkbox = page.getByRole("checkbox");
      await expect.element(checkbox).toBeDisabled();
      // A forced pointer click bypasses Playwright's enabled check, while the
      // browser still applies the native disabled-control behavior.
      await checkbox.click({ force: true });
      expect(editor.document).toEqual(before);
      await expect.element(checkbox).not.toBeChecked();
    });
  });
  describe("aria", () => {
    // TODO: The checkbox has no label or association with the task text.
    it.fails("names the checkbox using the task text", async ({
      setupEditor,
      page,
    }) => {
      await setupEditor({ initialContent: checklist(), props });
      const checkbox = page.getByRole("checkbox");
      await expect.element(checkbox).toBeVisible();
      expect(checkbox.element()).toHaveAccessibleName("Task");
    });
    it("exposes checked state through the native checkbox", async ({
      setupEditor,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent: checklist(),
        props,
      });
      await expect
        .element(page.getByRole("checkbox", { checked: false }))
        .toBeVisible();
      editor.updateBlock("task", { props: { checked: true } });
      await expect
        .element(page.getByRole("checkbox", { checked: true }))
        .toBeVisible();
    });
  });
  describe("axe", () => {
    // TODO: Axe reports label and target-size violations for the 12px-wide checkbox.
    it.fails.for([false, true])(
      "checks the checkbox in checked=%s state",
      async (checked, { setupEditor, page, runAxe }) => {
        await setupEditor({ initialContent: checklist(checked), props });
        const checkbox = page.getByRole("checkbox");
        await expect.element(checkbox).toBeVisible();
        expect((await runAxe(checkbox)).violations).toEqual([]);
      },
    );
  });
  describe("keyboard", () => {
    // Keyboard navigation between the editor body and interactive block controls is TBD.
    it.skip("supports Tab traversal in both directions with a visible focus indicator", async () => {
      // TODO: Define and verify keyboard navigation to and from checklist
      // checkboxes (including focus indicators) once navigation between the
      // editor body, UI elements, and interactive block controls is updated.
    });
    // TODO: Updating checked replaces the focused input and sends focus to body.
    it.fails("toggles with Space while retaining checkbox focus", async ({
      setupEditor,
      page,
      pressKey,
    }) => {
      await setupEditor({ initialContent: checklist(), props });
      const checkbox = page.getByRole("checkbox");
      checkbox.element().focus();
      await pressKey("Space");
      await expect.element(checkbox).toBeChecked();
      // A later refocus would mask the loss of focus during the toggle.
      expect(checkbox.element()).toHaveFocus();
      await pressKey("Space");
      await expect.element(checkbox).not.toBeChecked();
      expect(checkbox.element()).toHaveFocus();
    });
    it("allows forward and backward traversal past a disabled read-only checkbox", async ({
      setupEditor,
      page,
      pressKey,
    }) => {
      await setupEditor({
        initialContent: checklist(),
        props: { ...props, editable: false },
        outside: ({ children }) => (
          <>
            <button type="button">Before editor</button>
            {children}
            <button type="button">After editor</button>
          </>
        ),
      });
      const before = page.getByRole("button", {
        name: "Before editor",
        exact: true,
      });
      const after = page.getByRole("button", {
        name: "After editor",
        exact: true,
      });
      before.element().focus();
      await pressKey("Tab");
      await expect.element(after).toHaveFocus();
      await pressKey("Shift+Tab");
      await expect.element(before).toHaveFocus();
    });
    it("moves the caret from the start of a checklist item to the line above", async ({
      setupEditor,
      page,
      pressKey,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [
          {
            type: "heading",
            props: { level: 2, isToggleable: true },
            content: "Toggle heading",
            children: [
              { id: "above", type: "paragraph", content: "Heading child" },
            ],
          },
          {
            id: "task",
            type: "checkListItem",
            props: { checked: true },
            content: "Completed task",
          },
        ],
        props,
      });
      const toggle = page.getByRole("button", {
        name: editor.dictionary.toggle_blocks.toggle_button,
        exact: true,
      });
      await toggle.click();
      await expect.element(toggle).toHaveAttribute("aria-expanded", "true");
      editor.setTextCursorPosition("task", "start");
      editor.focus();

      await pressKey("ArrowUp");

      await expect
        .poll(() => editor.getTextCursorPosition().block.id)
        .toBe("above");
    });
  });
});
