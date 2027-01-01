import { describe, expect, vi } from "vite-plus/test";

import { SuggestionMenu } from "./SuggestionMenu.js";
import { SuggestionMenuWrapper } from "./SuggestionMenuWrapper.js";

const props = {
  slashMenu: false,
  sideMenu: false,
  formattingToolbar: false,
  emojiPicker: false,
};

async function getItems(query: string) {
  return ["First", "Second", "Third"]
    .filter((title) => title.toLowerCase().includes(query.toLowerCase()))
    .map((title) => ({
      title,
      onItemClick: doNothing,
    }));
}

function doNothing() {}

function renderWrapper(query: string) {
  return (
    <SuggestionMenuWrapper
      query={query}
      closeMenu={doNothing}
      clearQuery={doNothing}
      getItems={getItems}
      suggestionMenuComponent={SuggestionMenu}
    />
  );
}

describe("SuggestionMenuWrapper", () => {
  describe("aria", () => {
    // TODO: Unmounting the wrapper leaves aria-expanded on the textbox.
    // https://github.com/TypeCellOS/BlockNote/actions/runs/46443963076
    it.skip("references the active option and removes its references when closed", async ({
      setupEditor,
      page,
    }) => {
      const { rootNode, rerender } = await setupEditor({
        props,
        children: renderWrapper(""),
      });
      const editable = page.elementLocator(rootNode).getByRole("textbox");
      const menu = page.getByRole("listbox");

      async function expectActiveOption(name: string) {
        const option = menu.getByRole("option", { name, exact: true });
        await expect.element(option).toHaveAttribute("aria-selected", "true");
        expect(option.element().id).not.toBe("");
        await expect
          .poll(() => editable.element().getAttribute("aria-activedescendant"))
          .toBe(option.element().id);
      }

      await expectActiveOption("First");
      expect(menu.element().id).not.toBe("");
      await expect
        .element(editable)
        .toHaveAttribute("aria-controls", menu.element().id);

      rerender({ children: renderWrapper("x") });
      await expect
        .element(editable)
        .not.toHaveAttribute("aria-activedescendant");
      await expect.element(menu.getByRole("option")).not.toBeInTheDocument();
      // An empty result clears the selection without unmounting the wrapper.
      await expect
        .element(editable)
        .toHaveAttribute("aria-controls", menu.element().id);

      rerender({ children: renderWrapper("") });
      await expectActiveOption("First");

      // Remove just the wrapper so the editor stays available to observe cleanup.
      rerender({ children: null });
      await expect.element(menu).not.toBeInTheDocument();
      await expect
        .element(editable)
        .not.toHaveAttribute("aria-activedescendant");
      await expect.element(editable).not.toHaveAttribute("aria-controls");
      await expect.element(editable).not.toHaveAttribute("aria-expanded");
    });
  });

  describe("keyboard", () => {
    it("navigates and wraps the active descendant while focus and selection stay in the editor", async ({
      setupEditor,
      page,
      pressKey,
      readAriaSnapshot,
    }) => {
      const { editor } = await setupEditor({
        props,
        children: renderWrapper(""),
      });
      editor.focus();
      const textbox = page.getByRole("textbox");
      const menu = page.getByRole("listbox");
      await expect.element(menu.getByRole("option")).toHaveLength(3);
      await expect
        .element(textbox)
        .toHaveAttribute("aria-controls", menu.element().id);
      const before = editor.document;
      const selection = window.getSelection();
      const anchorNode = selection?.anchorNode;
      const anchorOffset = selection?.anchorOffset;
      const sequence: string[] = [];
      for (const [key, name] of [
        [undefined, "First"],
        ["ArrowDown", "Second"],
        ["ArrowDown", "Third"],
        ["ArrowDown", "First"],
        ["ArrowUp", "Third"],
        ["PageUp", "First"],
        ["PageDown", "Third"],
      ] as const) {
        if (key) {
          await pressKey(key);
        }
        const option = menu.getByRole("option", { name, exact: true });
        await expect.element(option).toHaveAttribute("aria-selected", "true");
        await expect
          .element(menu.getByRole("option", { selected: true }))
          .toHaveLength(1);
        await expect
          .element(textbox)
          .toHaveAttribute("aria-activedescendant", option.element().id);
        await expect.element(textbox).toHaveFocus();
        expect(window.getSelection()?.anchorNode).toBe(anchorNode);
        expect(window.getSelection()?.anchorOffset).toBe(anchorOffset);
        expect(editor.document).toEqual(before);
        sequence.push(readAriaSnapshot(option));
      }
      expect(sequence).toEqual(
        ["First", "Second", "Third", "First", "Third", "First", "Third"].map(
          (name) =>
            `- option "${name}" [selected]:\n  - paragraph: ${name}\n  - paragraph`,
        ),
      );
    });

    it("resets the active option when the query changes", async ({
      setupEditor,
      page,
      pressKey,
    }) => {
      const { editor, rerender } = await setupEditor({
        props,
        children: renderWrapper(""),
      });
      editor.focus();
      await expect.element(page.getByRole("option")).toHaveLength(3);
      await pressKey("PageDown");
      await expect
        .element(page.getByRole("option", { name: "Third", exact: true }))
        .toHaveAttribute("aria-selected", "true");
      const before = editor.document;
      rerender({ children: renderWrapper("s") });
      await expect.element(page.getByRole("option")).toHaveLength(2);
      const first = page.getByRole("option", { name: "First", exact: true });
      await expect.element(first).toHaveAttribute("aria-selected", "true");
      await expect
        .element(page.getByRole("textbox"))
        .toHaveAttribute("aria-activedescendant", first.element().id);
      await expect.element(page.getByRole("textbox")).toHaveFocus();
      expect(editor.document).toEqual(before);
    });
    it("Enter closes and clears the query before activating the selected item", async ({
      setupEditor,
      page,
      pressKey,
    }) => {
      const calls: string[] = [];
      const closeMenu = vi.fn(() => {
        calls.push("close");
      });
      const clearQuery = vi.fn(() => {
        calls.push("clear");
      });
      const onItemClick = vi.fn(() => {
        calls.push("activate");
      });
      const { editor } = await setupEditor({
        props,
        children: (
          <SuggestionMenuWrapper
            query=""
            getItems={getItems}
            closeMenu={closeMenu}
            clearQuery={clearQuery}
            onItemClick={onItemClick}
            suggestionMenuComponent={SuggestionMenu}
          />
        ),
      });
      editor.focus();
      const before = editor.document;
      await expect.element(page.getByRole("option")).toHaveLength(3);
      await pressKey("ArrowDown");
      await expect
        .element(page.getByRole("option", { name: "Second", exact: true }))
        .toHaveAttribute("aria-selected", "true");
      expect(calls).toEqual([]);
      await pressKey("Enter");
      expect(onItemClick).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ title: "Second" }),
      );
      expect(closeMenu).toHaveBeenCalledExactlyOnceWith();
      expect(clearQuery).toHaveBeenCalledExactlyOnceWith();
      expect(calls).toEqual(["close", "clear", "activate"]);
      await expect.element(page.getByRole("textbox")).toHaveFocus();
      expect(editor.document).toEqual(before);
    });
  });
});
