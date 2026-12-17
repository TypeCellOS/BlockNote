import "../../../style.css";
import {
  afterEach,
  describe,
  expect,
  vi,
  type TestContext,
} from "vite-plus/test";

const toggleId = "toggle-list-item";
const storageKey = `toggle-${toggleId}`;
const otherToggleId = "other-toggle-list-item";
const otherStorageKey = `toggle-${otherToggleId}`;
const props = {
  formattingToolbar: false,
  sideMenu: false,
  slashMenu: false,
  linkToolbar: false,
};

function seedToggleStorage(
  onTestFinished: TestContext["onTestFinished"],
  value: string | null = null,
  key = storageKey,
) {
  function write(value: string | null) {
    if (value === null) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, value);
    }
  }
  const previous = localStorage.getItem(key);
  onTestFinished(() => write(previous));
  write(value);
}

// Shared editing-keymap, indentation, and drag/drop regressions remain in
// ToggleWrapper/toggleBlocks.browser.test.ts. This suite covers the list
// item's controls, rendering, editor/storage integration, and accessibility.
describe("ToggleListItem", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("unit", () => {
    it("updates Add block when editability changes", async ({
      onTestFinished,
      setupEditor,
      page,
    }) => {
      seedToggleStorage(onTestFinished, "true");
      const { editor, rerender } = await setupEditor({
        initialContent: [
          { id: toggleId, type: "toggleListItem", content: "Details" },
        ],
        props,
      });
      const add = page.getByRole("button", {
        name: editor.dictionary.toggle_blocks.add_block_button,
        exact: true,
      });
      await expect.element(add).toBeVisible();
      rerender({ editable: false });
      await expect.element(add).not.toBeInTheDocument();
      rerender({ editable: true });
      await expect.element(add).toBeVisible();
    });

    it.for([true, false])(
      "shows and hides children in editable=%s mode without replacing the title",
      async (editable, { onTestFinished, setupEditor, page }) => {
        seedToggleStorage(onTestFinished);
        const { editor } = await setupEditor({
          initialContent: [
            {
              id: toggleId,
              type: "toggleListItem",
              content: "Details",
              children: [
                { id: "child", type: "paragraph", content: "Nested content" },
              ],
            },
          ],
          props: { ...props, editable },
        });
        const title = page
          .getByRole("paragraph")
          .filter({ hasText: "Details" });
        const original = title.element();
        const child = page.getByText("Nested content", {
          exact: true,
        });
        const toggle = page.getByRole("button", {
          name: editor.dictionary.toggle_blocks.toggle_button,
          exact: true,
        });
        await expect.element(child).not.toBeVisible();
        await toggle.click();
        await expect.element(child).toBeVisible();
        await toggle.click();
        await expect.element(child).not.toBeVisible();
        expect(title.element()).toBe(original);
      },
    );

    it.for([true, false])(
      "renders Add block only for an open empty editable list item (editable=%s)",
      async (editable, { onTestFinished, setupEditor, page }) => {
        seedToggleStorage(onTestFinished);
        const { editor } = await setupEditor({
          initialContent: [
            { id: toggleId, type: "toggleListItem", content: "Details" },
          ],
          props: { ...props, editable },
        });
        const toggle = page.getByRole("button", {
          name: editor.dictionary.toggle_blocks.toggle_button,
          exact: true,
        });
        const add = page.getByRole("button", {
          name: editor.dictionary.toggle_blocks.add_block_button,
          exact: true,
        });
        await expect.element(add).not.toBeInTheDocument();
        await toggle.click();
        await expect.element(add).toHaveLength(editable ? 1 : 0);
        await toggle.click();
        await expect.element(add).not.toBeInTheDocument();
        await toggle.click();
        await expect.element(add).toHaveLength(editable ? 1 : 0);
      },
    );

    it("updates the empty placeholder as children are added, replaced, and removed", async ({
      onTestFinished,
      setupEditor,
      page,
    }) => {
      seedToggleStorage(onTestFinished, "true");
      const { editor } = await setupEditor({
        initialContent: [
          { id: toggleId, type: "toggleListItem", content: "Details" },
        ],
        props,
      });
      const add = page.getByRole("button", {
        name: editor.dictionary.toggle_blocks.add_block_button,
        exact: true,
      });
      const original = add.element();
      editor.updateBlock(toggleId, { content: "Renamed" });
      await expect.element(add).toHaveLength(1);
      expect(add.element()).toBe(original);
      editor.updateBlock(toggleId, {
        children: [{ id: "child", type: "paragraph", content: "First child" }],
      });
      await expect.element(add).not.toBeInTheDocument();
      await expect
        .element(page.getByText("First child", { exact: true }))
        .toBeVisible();
      editor.updateBlock(toggleId, {
        children: [
          {
            id: "replacement",
            type: "paragraph",
            content: "Replacement child",
          },
        ],
      });
      await expect
        .element(page.getByText("Replacement child", { exact: true }))
        .toBeVisible();
      editor.removeBlocks(["replacement"]);
      await expect.element(add).toHaveLength(1);
      await expect.element(add).toBeVisible();
    });
  });

  describe("integration", () => {
    it.for([true, false])(
      "restores an empty open toggle list item with editable=%s",
      async (editable, { onTestFinished, setupEditor, page }) => {
        seedToggleStorage(onTestFinished, "true");
        const { editor } = await setupEditor({
          initialContent: [
            { id: toggleId, type: "toggleListItem", content: "Details" },
          ],
          props: { editable, formattingToolbar: false, sideMenu: false },
        });
        await expect
          .element(
            page.getByRole("button", {
              name: editor.dictionary.toggle_blocks.toggle_button,
              exact: true,
            }),
          )
          .toHaveAttribute("aria-expanded", "true");
        const add = page.getByRole("button", {
          name: editor.dictionary.toggle_blocks.add_block_button,
          exact: true,
        });
        if (editable) {
          await expect.element(add).toBeVisible();
        } else {
          await expect.element(add).not.toBeInTheDocument();
        }
        expect(localStorage.getItem(storageKey)).toBe("true");
      },
    );

    it("keeps a collapsed toggle closed when its children are removed", async ({
      onTestFinished,
      setupEditor,
      page,
    }) => {
      seedToggleStorage(onTestFinished);
      const { editor } = await setupEditor({
        mountType: "dom",
        initialContent: [
          {
            id: toggleId,
            type: "toggleListItem",
            content: "Details",
            children: [
              { id: "child", type: "paragraph", content: "Nested content" },
            ],
          },
        ],
      });
      const setItem = vi.spyOn(Storage.prototype, "setItem");
      editor.removeBlocks(editor.getBlock(toggleId)!.children);
      await expect
        .element(
          page.getByRole("button", {
            name: editor.dictionary.toggle_blocks.toggle_button,
            exact: true,
          }),
        )
        .toHaveAttribute("aria-expanded", "false");
      await expect
        .element(
          page.getByRole("button", {
            name: editor.dictionary.toggle_blocks.add_block_button,
            exact: true,
          }),
        )
        .not.toBeInTheDocument();
      expect(setItem).not.toHaveBeenCalled();
    });

    it.for([null, "false", "true", "invalid"])(
      "reads stored state %s on creation",
      async (saved, { onTestFinished, setupEditor, page }) => {
        seedToggleStorage(onTestFinished, saved);
        const { editor } = await setupEditor({
          initialContent: [
            {
              id: toggleId,
              type: "toggleListItem",
              content: "Details",
              children: [
                { id: "child", type: "paragraph", content: "Nested content" },
              ],
            },
          ],
          props: { editable: false },
        });
        const toggle = page.getByRole("button", {
          name: editor.dictionary.toggle_blocks.toggle_button,
          exact: true,
        });
        await expect
          .element(toggle)
          .toHaveAttribute("aria-expanded", String(saved === "true"));
        expect(localStorage.getItem(storageKey)).toBe(saved);
      },
    );

    it.for([true, false])(
      "preserves open=%s through view rerenders, block updates, and a fresh editor",
      async (open, { onTestFinished, setupEditor, page }) => {
        seedToggleStorage(onTestFinished);
        const { editor, rerender } = await setupEditor({
          initialContent: [
            {
              id: toggleId,
              type: "toggleListItem",
              content: "Details",
              children: [
                { id: "child", type: "paragraph", content: "Nested content" },
              ],
            },
          ],
          props: { editable: false },
        });
        const first = page.getByRole("document").nth(0);
        const toggle = first.getByRole("button", {
          name: editor.dictionary.toggle_blocks.toggle_button,
          exact: true,
        });
        await toggle.click();
        if (!open) {
          await toggle.click();
        }
        rerender({ theme: "dark" });
        await expect
          .element(toggle)
          .toHaveAttribute("aria-expanded", String(open));
        editor.updateBlock(toggleId, {
          props: { textColor: "red" },
          content: "Renamed",
        });
        await expect
          .element(first.getByRole("paragraph").filter({ hasText: "Renamed" }))
          .toBeVisible();
        await expect
          .element(toggle)
          .toHaveAttribute("aria-expanded", String(open));
        expect(localStorage.getItem(storageKey)).toBe(String(open));
        // A separate editor reads the saved state rather than retaining the frame's closure.
        const { editor: recreated } = await setupEditor({
          initialContent: editor.document,
          props: { editable: false },
        });
        expect(recreated).not.toBe(editor);
        const restored = page.getByRole("document").nth(1);
        await expect
          .element(
            restored.getByRole("button", {
              name: editor.dictionary.toggle_blocks.toggle_button,
              exact: true,
            }),
          )
          .toHaveAttribute("aria-expanded", String(open));
        const child = restored.getByText("Nested content", {
          exact: true,
        });
        if (open) {
          await expect.element(child).toBeVisible();
        } else {
          await expect.element(child).not.toBeVisible();
        }
      },
    );

    it("keeps toggle states independent by block id", async ({
      onTestFinished,
      setupEditor,
      page,
    }) => {
      seedToggleStorage(onTestFinished);
      seedToggleStorage(onTestFinished, "true", otherStorageKey);
      const { editor } = await setupEditor({
        mountType: "dom",
        initialContent: [
          { id: toggleId, type: "toggleListItem", content: "Details" },
          {
            id: otherToggleId,
            type: "toggleListItem",
            content: "Other",
          },
        ],
      });
      editor.isEditable = false;
      const toggles = page.getByRole("button", {
        name: editor.dictionary.toggle_blocks.toggle_button,
        exact: true,
      });
      await expect
        .element(toggles.nth(0))
        .toHaveAttribute("aria-expanded", "false");
      await expect
        .element(toggles.nth(1))
        .toHaveAttribute("aria-expanded", "true");
      await toggles.nth(0).click();
      expect(localStorage.getItem(storageKey)).toBe("true");
      expect(localStorage.getItem(otherStorageKey)).toBe("true");
      await toggles.nth(1).click();
      expect(localStorage.getItem(otherStorageKey)).toBe("false");
      expect(localStorage.getItem(storageKey)).toBe("true");
      await expect
        .element(toggles.nth(0))
        .toHaveAttribute("aria-expanded", "true");
    });

    it("opens and saves state when children are added, without rewriting it on unrelated updates or removals", async ({
      onTestFinished,
      setupEditor,
      page,
    }) => {
      seedToggleStorage(onTestFinished);
      const { editor } = await setupEditor({
        mountType: "dom",
        initialContent: [
          { id: toggleId, type: "toggleListItem", content: "Details" },
        ],
      });
      const setItem = vi.spyOn(Storage.prototype, "setItem");
      const toggle = page.getByRole("button", {
        name: editor.dictionary.toggle_blocks.toggle_button,
        exact: true,
      });
      editor.updateBlock(toggleId, {
        children: [
          { id: "one", type: "paragraph", content: "One" },
          { id: "two", type: "paragraph", content: "Two" },
        ],
      });
      await expect.element(toggle).toHaveAttribute("aria-expanded", "true");
      expect(setItem).toHaveBeenCalledExactlyOnceWith(storageKey, "true");
      setItem.mockClear();
      editor.updateBlock(toggleId, { content: "Renamed" });
      editor.removeBlocks(["one"]);
      await expect
        .element(page.getByText("Two", { exact: true }))
        .toBeVisible();
      editor.removeBlocks(["two"]);
      await expect
        .element(
          page.getByRole("button", {
            name: editor.dictionary.toggle_blocks.add_block_button,
            exact: true,
          }),
        )
        .toBeVisible();
      expect(setItem).not.toHaveBeenCalled();
      expect(localStorage.getItem(storageKey)).toBe("true");
    });

    it("adds one empty default child, preserves neighboring content, and moves the caret into it", async ({
      onTestFinished,
      setupEditor,
      page,
    }) => {
      seedToggleStorage(onTestFinished, "true");
      const { editor } = await setupEditor({
        initialContent: [
          { id: toggleId, type: "toggleListItem", content: "Details" },
          { id: "neighbor", type: "paragraph", content: "Neighbor" },
        ],
        props: { formattingToolbar: false, sideMenu: false },
      });
      const before = editor.document;
      const add = page.getByRole("button", {
        name: editor.dictionary.toggle_blocks.add_block_button,
        exact: true,
      });
      await add.click();
      const children = editor.getBlock(toggleId)!.children;
      expect(children).toHaveLength(1);
      expect(children[0]).toMatchObject({
        type: "paragraph",
        content: [],
        children: [],
      });
      expect(editor.document).toEqual([
        { ...before[0], children },
        ...before.slice(1),
      ]);
      expect(editor.getTextCursorPosition().block.id).toBe(children[0].id);
      await expect.element(page.getByRole("textbox")).toHaveFocus();
      await expect.element(add).not.toBeInTheDocument();
    });

    it("preserves editor selection and document when clicking the toggle", async ({
      onTestFinished,
      setupEditor,
      page,
      selectText,
      compareDocuments,
    }) => {
      seedToggleStorage(onTestFinished);
      const { editor } = await setupEditor({
        initialContent: [
          {
            id: toggleId,
            type: "toggleListItem",
            content: "Details",
            children: [
              { id: "child", type: "paragraph", content: "Nested content" },
            ],
          },
          { id: "neighbor", type: "paragraph", content: "Selected text" },
        ],
        props: { formattingToolbar: false, sideMenu: false },
      });
      editor.focus();
      selectText(editor, "Selected text");
      const before = editor.document;
      const toggle = page.getByRole("button", {
        name: editor.dictionary.toggle_blocks.toggle_button,
        exact: true,
      });
      await toggle.click();
      expect(editor.getSelectedText()).toBe("Selected text");
      await toggle.click();
      expect(editor.getSelectedText()).toBe("Selected text");
      await expect.element(page.getByRole("textbox")).toHaveFocus();
      expect(compareDocuments(before, editor.document)).toBe("(no changes)");
    });

    it("persists expansion without changing the read-only document", async ({
      onTestFinished,
      setupEditor,
      page,
      compareDocuments,
    }) => {
      seedToggleStorage(onTestFinished);
      const { editor } = await setupEditor({
        mountType: "dom",
        initialContent: [
          {
            id: toggleId,
            type: "toggleListItem",
            content: "Details",
            children: [
              { id: "child", type: "paragraph", content: "Nested content" },
            ],
          },
        ],
      });
      editor.isEditable = false;
      const before = editor.document;
      const toggleButton = page.getByRole("button", {
        name: editor.dictionary.toggle_blocks.toggle_button,
        exact: true,
      });
      const nestedContent = page.getByText("Nested content", {
        exact: true,
      });
      await expect.element(nestedContent).not.toBeVisible();
      expect(localStorage.getItem(storageKey)).toBeNull();

      await toggleButton.click();
      await expect.element(nestedContent).toBeVisible();
      expect(localStorage.getItem(storageKey)).toBe("true");
      expect(compareDocuments(before, editor.document)).toBe("(no changes)");

      await toggleButton.click();
      await expect.element(nestedContent).not.toBeVisible();
      expect(localStorage.getItem(storageKey)).toBe("false");
      expect(compareDocuments(before, editor.document)).toBe("(no changes)");
    });
  });

  describe("aria", () => {
    it("exposes Add block only while the empty toggle is expanded", async ({
      onTestFinished,
      setupEditor,
      page,
    }) => {
      seedToggleStorage(onTestFinished);
      const { editor } = await setupEditor({
        initialContent: [
          { id: toggleId, type: "toggleListItem", content: "Details" },
        ],
        props: { formattingToolbar: false, sideMenu: false },
      });
      const toggle = page.getByRole("button", {
        name: editor.dictionary.toggle_blocks.toggle_button,
        exact: true,
      });
      await toggle.click();
      await expect.element(page.getByRole("textbox"))
        .toMatchAriaInlineSnapshot(`
        - textbox:
          - list:
            - listitem:
              - button "Expand or collapse" [expanded]
              - paragraph: Details
              - button "Empty toggle. Click to add a block."
      `);
      await toggle.click();
      await expect.element(page.getByRole("textbox"))
        .toMatchAriaInlineSnapshot(`
        - textbox:
          - list:
            - listitem:
              - button "Expand or collapse"
              - paragraph: Details
      `);
    });

    it("exposes the list item and expanded state while hiding collapsed children", async ({
      onTestFinished,
      setupEditor,
      page,
    }) => {
      seedToggleStorage(onTestFinished);
      const { editor: blockNoteEditor } = await setupEditor({
        initialContent: [
          {
            id: toggleId,
            type: "toggleListItem",
            content: "Details",
            children: [
              { id: "child", type: "paragraph", content: "Nested content" },
            ],
          },
        ],
        props: { editable: false, theme: "light" },
      });
      const toggleButton = page.getByRole("button", {
        name: blockNoteEditor.dictionary.toggle_blocks.toggle_button,
        exact: true,
      });
      const editor = page.getByRole("document");
      await expect.element(editor).toMatchAriaInlineSnapshot(`
        - document:
          - list:
            - listitem:
              - button "Expand or collapse"
              - paragraph: Details
      `);
      await toggleButton.click();
      await expect.element(editor).toMatchAriaInlineSnapshot(`
        - document:
          - list:
            - listitem:
              - button "Expand or collapse" [expanded]
              - paragraph: Details
              - paragraph: Nested content
      `);
      await toggleButton.click();
      await expect.element(editor).toMatchAriaInlineSnapshot(`
        - document:
          - list:
            - listitem:
              - button "Expand or collapse"
              - paragraph: Details
      `);
    });
  });

  describe("axe", () => {
    // TODO: The shared Add block control is below the 24px axe target-size
    // threshold in Chromium/Firefox (also documented in Heading/block.browser.test.tsx).
    it("checks the editable empty toggle with its Add block action", async ({
      browserName,
      skip,
      onTestFinished,
      setupEditor,
      page,
      runAxe,
    }) => {
      skip(browserName !== "webkit");
      seedToggleStorage(onTestFinished);
      const { editor } = await setupEditor({
        initialContent: [
          { id: toggleId, type: "toggleListItem", content: "Details" },
        ],
        domAttributes: { editor: { "aria-label": "Document" } },
        props: { formattingToolbar: false, sideMenu: false },
      });
      const textbox = page.getByRole("textbox");
      await expect.element(textbox).toBeVisible();
      expect((await runAxe(textbox)).violations).toEqual([]);
      await page
        .getByRole("button", {
          name: editor.dictionary.toggle_blocks.toggle_button,
          exact: true,
        })
        .click();
      await expect
        .element(
          page.getByRole("button", {
            name: editor.dictionary.toggle_blocks.add_block_button,
            exact: true,
          }),
        )
        .toBeVisible();
      expect((await runAxe(textbox)).violations).toEqual([]);
    });

    it("checks collapsed and expanded read-only toggle list items", async ({
      onTestFinished,
      setupEditor,
      page,
      runAxe,
    }) => {
      seedToggleStorage(onTestFinished);
      const { editor } = await setupEditor({
        // Supply the host editor name so this scan tests the list item content.
        domAttributes: { editor: { "aria-label": "Document" } },
        initialContent: [
          {
            id: toggleId,
            type: "toggleListItem",
            content: "Details",
            children: [
              { id: "child", type: "paragraph", content: "Nested content" },
            ],
          },
        ],
        props: { editable: false, theme: "light" },
      });
      const readOnlyDocument = page.getByRole("document");
      await expect.element(readOnlyDocument).toBeVisible();
      expect((await runAxe(readOnlyDocument)).violations).toEqual([]);

      await page
        .getByRole("button", {
          name: editor.dictionary.toggle_blocks.toggle_button,
          exact: true,
        })
        .click();
      await expect
        .element(page.getByText("Nested content", { exact: true }))
        .toBeVisible();
      expect((await runAxe(readOnlyDocument)).violations).toEqual([]);
    });
  });

  describe("keyboard", () => {
    it("tabs forward and backward through Add block with a visible focus ring and allows leaving", async ({
      onTestFinished,
      setupEditor,
      page,
      pressKey,
      captureFocusOutline,
    }) => {
      seedToggleStorage(onTestFinished);
      const { editor } = await setupEditor({
        initialContent: [
          { id: toggleId, type: "toggleListItem", content: "Details" },
        ],
        props,
        outside: ({ children }) => (
          <>
            <button type="button">Before editor</button>
            {children}
            <button type="button">After editor</button>
          </>
        ),
      });
      const toggle = page.getByRole("button", {
        name: editor.dictionary.toggle_blocks.toggle_button,
        exact: true,
      });
      // Entry from editable text is still undefined (the skipped test below).
      // Start on the toggle to exercise its existing sibling navigation.
      await toggle.click();
      toggle.element().focus();
      await expect.element(toggle).toHaveFocus();
      const add = page.getByRole("button", {
        name: editor.dictionary.toggle_blocks.add_block_button,
        exact: true,
      });
      await expect.element(add).toBeVisible();
      const compareOutline = captureFocusOutline(add);
      await pressKey("Tab");
      await expect.element(add).toHaveFocus();
      await compareOutline();
      await pressKey("Shift+Tab");
      await expect.element(toggle).toHaveFocus();
      await pressKey("Tab");
      await expect.element(add).toHaveFocus();
      await pressKey("Tab");
      await expect
        .element(
          page.getByRole("button", { name: "After editor", exact: true }),
        )
        .toHaveFocus();
      await pressKey("Shift+Tab");
      await expect.element(add).toHaveFocus();
      await compareOutline();
    });

    for (const key of ["Enter", "Space"]) {
      // Firefox routes Enter on the focused button into editable text instead
      // of adding a child. TODO: Remove the skip once editor key handling is fixed.
      it(`activates Add block with ${key} and returns to editing its child`, async ({
        browserName,
        skip,
        onTestFinished,
        setupEditor,
        page,
        pressKey,
      }) => {
        skip(browserName === "firefox" && key === "Enter");
        seedToggleStorage(onTestFinished);
        const { editor } = await setupEditor({
          initialContent: [
            { id: toggleId, type: "toggleListItem", content: "Details" },
          ],
          props,
          outside: ({ children }) => (
            <>
              <button type="button">Before editor</button>
              {children}
              <button type="button">After editor</button>
            </>
          ),
        });
        const toggle = page.getByRole("button", {
          name: editor.dictionary.toggle_blocks.toggle_button,
          exact: true,
        });
        // Entry from editable text is still undefined (the skipped test below).
        // Start on the toggle to exercise its existing sibling navigation.
        await toggle.click();
        toggle.element().focus();
        await expect.element(toggle).toHaveFocus();
        const add = page.getByRole("button", {
          name: editor.dictionary.toggle_blocks.add_block_button,
          exact: true,
        });
        await expect.element(add).toBeVisible();
        await pressKey("Tab");
        await expect.element(add).toHaveFocus();
        await pressKey(key);
        const children = editor.getBlock(toggleId)!.children;
        expect(children).toHaveLength(1);
        expect(editor.getTextCursorPosition().block.id).toBe(children[0].id);
        await expect.element(page.getByRole("textbox")).toHaveFocus();
        await expect.element(add).not.toBeInTheDocument();
        await pressKey("x");
        expect(editor.getBlock(children[0])!.content).toEqual([
          { type: "text", text: "x", styles: {} },
        ]);
      });
    }

    // Keyboard access to toggle controls from within an editable block is not implemented.
    it.skip("editable toggle list item: toggle is keyboard accessible while the editor has focus", async () => {
      // TODO: The keyboard interaction for controls within an editable editor is TBD.
      // Reach the toggle while the editor has focus, expand/collapse its children,
      // and return to editing without changing the document content.
      // In editable mode, skip the toggle in page tab navigation outside the editor;
      // in read-only mode it must remain a regular tab stop (tested below).
      // Capture its focus indicator and announcements of its name, role and expanded state.
      // A direct toggle shortcut alone would not require a full browser test;
      // this placeholder covers the eventual keyboard focus/navigation behavior.
    });

    it.for(["Enter", "Space"])(
      "read-only toggle list item: Tab navigation and visible focus after %s",
      async (
        key,
        {
          onTestFinished,
          setupEditor,
          page,
          focusUntil,
          pressKey,
          captureFocusOutline,
        },
      ) => {
        seedToggleStorage(onTestFinished);
        const { editor } = await setupEditor({
          initialContent: [
            {
              id: toggleId,
              type: "toggleListItem",
              content: "Details",
              children: [
                { id: "child", type: "paragraph", content: "Nested content" },
              ],
            },
          ],
          props: { ...props, editable: false },
          outside: ({ children }) => (
            <>
              <button type="button">Before editor</button>
              {children}
              <button type="button">After editor</button>
            </>
          ),
        });
        page
          .getByRole("button", { name: "Before editor", exact: true })
          .element()
          .focus();
        const toggleButton = page.getByRole("button", {
          name: editor.dictionary.toggle_blocks.toggle_button,
          exact: true,
        });
        await expect.element(toggleButton).toBeVisible();
        const compareFocusOutline = captureFocusOutline(toggleButton);
        await focusUntil(toggleButton);
        await expect.element(toggleButton).toHaveFocus();
        await compareFocusOutline(toggleButton);

        await pressKey(key);
        await expect.element(toggleButton).toHaveFocus();
        await compareFocusOutline(toggleButton);
        await expect
          .element(toggleButton)
          .toHaveAttribute("aria-expanded", "true");
        await pressKey(key);
        await expect.element(toggleButton).toHaveFocus();
        await compareFocusOutline(toggleButton);

        await expect
          .element(toggleButton)
          .toHaveAttribute("aria-expanded", "false");

        await pressKey("Tab");
        await expect
          .element(
            page.getByRole("button", { name: "After editor", exact: true }),
          )
          .toHaveFocus();
        await pressKey("Shift+Tab");
        await expect.element(toggleButton).toHaveFocus();
        await compareFocusOutline(toggleButton);
      },
    );
  });
});
