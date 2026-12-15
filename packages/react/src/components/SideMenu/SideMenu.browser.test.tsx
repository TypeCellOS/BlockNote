import { SideMenuExtension } from "@blocknote/core/extensions";
import { assert, describe, expect } from "vite-plus/test";
import { SideMenu } from "./SideMenu.js";
import { DragHandleMenu } from "./DragHandleMenu/DragHandleMenu.js";

describe("SideMenu", () => {
  describe("unit", () => {
    it("renders custom children instead of the default buttons", async ({
      setupEditor,
      page,
    }) => {
      await setupEditor({
        props: { sideMenu: false },
        children: (
          <SideMenu>
            <button>Custom action</button>
          </SideMenu>
        ),
      });
      await expect.element(page.getByRole("button")).toHaveLength(1);
      await expect
        .element(
          page.getByRole("button", { name: "Custom action", exact: true }),
        )
        .toBeVisible();
    });

    it("passes a custom drag handle menu to its button", async ({
      setupEditor,
      page,
    }) => {
      const { editor } = await setupEditor({
        props: { sideMenu: false },
        children: (
          <SideMenu
            dragHandleMenu={() => (
              <DragHandleMenu>
                <button role="menuitem">Custom action</button>
              </DragHandleMenu>
            )}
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
      await page
        .getByRole("button", {
          name: editor.dictionary.side_menu.drag_handle_label,
          exact: true,
        })
        .click();
      await expect
        .element(page.getByRole("menu").getByRole("menuitem"))
        .toHaveLength(1);
      await expect
        .element(
          page.getByRole("menuitem", { name: "Custom action", exact: true }),
        )
        .toBeVisible();
    });
  });

  describe("keyboard", () => {
    it("F6 reveals and focuses the hidden side menu for a selected image", async ({
      setupEditor,
      pressKey,
    }) => {
      const { editor, rootNode } = await setupEditor({
        props: { formattingToolbar: false },
        initialContent: [
          { id: "intro", type: "paragraph", content: "Intro" },
          { id: "photo", type: "image", props: { url: "/image.svg" } },
          { type: "paragraph", content: "After" },
        ],
      });
      editor.setTextCursorPosition("intro", "end");
      editor.focus();
      await pressKey("ArrowDown");
      expect(editor.getTextCursorPosition().block.id).toBe("photo");
      const selection = editor.prosemirrorState.selection;
      expect(rootNode.querySelector(".bn-side-menu")).toBeNull();

      await pressKey("F6");
      expect(editor.getExtension(SideMenuExtension)?.store.state?.blockId).toBe(
        "photo",
      );
      expect(document.activeElement).toBe(
        rootNode.querySelector(".bn-side-menu"),
      );
      expect(editor.prosemirrorState.selection.eq(selection)).toBe(true);
    });

    it("F6 reveals and focuses the side menu at the head of a backward selection", async ({
      setupEditor,
      pressKey,
    }) => {
      const { editor, rootNode } = await setupEditor({
        props: { formattingToolbar: false },
        initialContent: [
          { id: "first", type: "paragraph", content: "First" },
          { id: "second", type: "paragraph", content: "Second" },
        ],
      });
      editor.setTextCursorPosition("second", "start");
      editor.focus();
      await pressKey("Shift+ArrowLeft");
      const selection = editor.prosemirrorState.selection;
      expect(selection.head).toBeLessThan(selection.anchor);
      expect(rootNode.querySelector(".bn-side-menu")).toBeNull();

      await pressKey("F6");
      expect(editor.getExtension(SideMenuExtension)?.store.state?.blockId).toBe(
        "first",
      );
      expect(document.activeElement).toBe(
        rootNode.querySelector(".bn-side-menu"),
      );
      expect(editor.prosemirrorState.selection.eq(selection)).toBe(true);
    });

    it("Enter focuses the first side menu control", async ({
      setupEditor,
      page,
      pressKey,
    }) => {
      const { rootNode } = await setupEditor({
        props: { sideMenu: false },
        children: (
          <SideMenu>
            <button>First action</button>
            <button>Second action</button>
          </SideMenu>
        ),
      });
      const menu = rootNode.querySelector<HTMLElement>(".bn-side-menu");
      assert(menu);
      menu.focus();
      await pressKey("Enter");
      await expect
        .element(page.getByRole("button", { name: "First action" }))
        .toHaveFocus();
    });

    it("Escape returns focus from a side menu control to the side menu", async ({
      setupEditor,
      page,
      pressKey,
    }) => {
      const { rootNode } = await setupEditor({
        props: { sideMenu: false },
        children: (
          <SideMenu>
            <button>Custom action</button>
          </SideMenu>
        ),
      });
      page.getByRole("button", { name: "Custom action" }).element().focus();

      await pressKey("Escape");
      expect(document.activeElement).toBe(
        rootNode.querySelector(".bn-side-menu"),
      );
    });

    it.for(["forward", "backward"] as const)(
      "tabs %s through both controls and wraps",
      async (direction, { setupEditor, page, pressKey, readAriaSnapshot }) => {
        const { editor } = await setupEditor({
          props: { sideMenu: false },
          children: <SideMenu />,
        });
        const extension = editor.getExtension(SideMenuExtension);
        assert(extension);
        extension.store.setState({
          show: true,
          blockId: editor.document[0].id,
          referencePos: new DOMRect(),
        });
        const add = page.getByRole("button", {
          name: editor.dictionary.side_menu.add_block_label,
          exact: true,
        });
        const drag = page.getByRole("button", {
          name: editor.dictionary.side_menu.drag_handle_label,
          exact: true,
        });
        const [first, last] =
          direction === "forward" ? [add, drag] : [drag, add];
        await expect.element(first).toBeVisible();
        first.element().focus();
        const before = editor.document;
        const key = direction === "forward" ? "Tab" : "Shift+Tab";
        const sequence = [readAriaSnapshot(first)];
        await pressKey(key);
        await expect.element(last).toHaveFocus();
        sequence.push(readAriaSnapshot(last));
        const expected = [
          '- button "Add block":\n  - img',
          '- button "Open block menu":\n  - img',
        ];
        expect(sequence).toEqual(
          direction === "forward" ? expected : expected.toReversed(),
        );
        await pressKey(key);
        await expect.element(first).toHaveFocus();
        expect(editor.document).toEqual(before);
      },
    );
  });
});
