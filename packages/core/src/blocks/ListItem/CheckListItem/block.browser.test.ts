import { expect } from "vite-plus/test";
import type { Block } from "../../defaultBlocks.js";

/**
 * Tests for CheckListItem block behaviour, especially that the checkbox
 * respects the editor's editable state (disabled when not editable,
 * and change handler no-ops when not editable).
 */
function getCheckboxFromView(view: {
  dom: HTMLElement | DocumentFragment;
}): HTMLInputElement {
  const el = view.dom.querySelector('input[type="checkbox"]');
  if (!(el instanceof HTMLInputElement)) {
    throw new Error("Checkbox input not found in rendered output");
  }
  return el;
}

it("renders checkbox as enabled when editor is editable", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({ mountType: false });
  const block: Block = {
    id: "1",
    type: "checkListItem",
    props: {
      backgroundColor: "default",
      textAlignment: "left",
      textColor: "default",
      checked: false,
    },
    content: [],
    children: [],
  };
  const spec = editor.schema.blockSpecs.checkListItem;
  const view = spec.implementation.render!(block, editor);
  const checkbox = getCheckboxFromView(view);
  expect(checkbox.disabled).toBe(false);
});

it("renders checkbox as disabled when editor is not editable", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({ mountType: false });
  editor.isEditable = false;
  const block: Block = {
    id: "1",
    type: "checkListItem",
    props: {
      backgroundColor: "default",
      textAlignment: "left",
      textColor: "default",
      checked: false,
    },
    content: [],
    children: [],
  };
  const spec = editor.schema.blockSpecs.checkListItem;
  const view = spec.implementation.render!(block, editor);
  const checkbox = getCheckboxFromView(view);
  expect(checkbox.disabled).toBe(true);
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
  });
  const toggle = page.getByRole("button", {
    name: editor.dictionary.toggle_blocks.toggle_button,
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
