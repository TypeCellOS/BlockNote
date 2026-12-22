import { LiveAnnouncerExtension } from "@blocknote/core/extensions";
import { describe, expect, vi } from "vite-plus/test";
import type { Locator } from "vite-plus/test/browser";
import type { BrowserContext } from "../../../../../tests/src/fixtures/editor.js";
import { FormattingToolbar } from "./FormattingToolbar.js";

async function arrowUntil(
  page: BrowserContext["page"],
  pressKey: BrowserContext["pressKey"],
  isTarget: (locator: Locator) => boolean | Promise<boolean>,
  direction: "forward" | "backward" = "forward",
) {
  const key = direction === "forward" ? "ArrowRight" : "ArrowLeft";
  const visited = new Set<Element>();
  if (!document.activeElement) {
    throw new Error(`${key}: document.activeElement is null`);
  }
  visited.add(document.activeElement);

  for (let presses = 0; presses < 100; presses++) {
    await pressKey(key);
    const active = document.activeElement;
    if (!active) {
      throw new Error(`${key}: document.activeElement is null`);
    }
    if (visited.has(active)) {
      throw new Error(
        `${key}: focus cycled or stopped moving before finding the target`,
      );
    }
    visited.add(active);

    const locator = page.elementLocator(active);
    if (await isTarget(locator)) {
      return locator;
    }
  }
  throw new Error(
    `${key}: could not find the focus target after 100 keypresses`,
  );
}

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

      await expect.element(toolbar).toBeVisible();
      toolbar.element().focus();
      await pressKey("Enter");

      await expect
        .element(
          toolbar.getByRole("button", {
            name: editor.dictionary.slash_menu.paragraph.title,
            exact: true,
          }),
        )
        .toHaveFocus();
      expect(editor.getSelectedText()).toBe("selected text");

      await pressKey("ArrowRight");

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
        - toolbar "Text formatting":
          - button "Custom action"
      `);
    });

    it("announces when the desktop formatting toolbar becomes visible, not on every selection change", async ({
      setupEditor,
      selectText,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [
          { id: "p", type: "paragraph", content: "First second" },
        ],
      });
      const announcer = editor.getExtension(LiveAnnouncerExtension);
      if (!announcer) {
        throw new Error("Expected LiveAnnouncerExtension to be registered");
      }
      const announce = vi.spyOn(announcer, "announce");
      const region =
        editor.domElement?.parentElement?.querySelector(".bn-live-announcer");
      expect(region?.textContent).toBe("");

      editor.focus();
      selectText(editor, "First");
      const toolbar = page.getByRole("toolbar", {
        name: editor.dictionary.formatting_toolbar.aria_label,
        exact: true,
      });
      await expect.element(toolbar).toBeVisible();
      await expect
        .poll(() => region?.textContent)
        .toBe(editor.dictionary.formatting_toolbar.available_announcement);
      expect(announce).toHaveBeenCalledTimes(1);

      // Changing selection while the toolbar stays visible must not re-announce.
      selectText(editor, "second");
      await expect.element(toolbar).toBeVisible();
      expect(announce).toHaveBeenCalledTimes(1);

      // Collapsing and selecting again should announce once more.
      editor.setTextCursorPosition("p", "start");
      await expect.element(toolbar).not.toBeInTheDocument();
      selectText(editor, "First");
      await expect.element(toolbar).toBeVisible();
      await expect.poll(() => announce.mock.calls.length).toBe(2);
      expect(region?.textContent).toBe(
        editor.dictionary.formatting_toolbar.available_announcement,
      );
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
    it("F6 reaches the floating toolbar when a text selection opens it", async ({
      setupEditor,
      selectText,
      pressKey,
      page,
    }) => {
      const { editor } = await setupEditor({
        skin: "mantine",
        props: { sideMenu: false },
        initialContent: [{ type: "paragraph", content: "Select me" }],
      });
      editor.focus();
      await pressKey("F6");
      await expect.element(page.getByRole("textbox")).toHaveFocus();

      selectText(editor, "Select me");
      const toolbar = page.getByRole("toolbar");
      await expect.element(toolbar).toBeVisible();
      await pressKey("F6");
      await expect.element(toolbar).toHaveFocus();
      await pressKey("F6");
      await expect.element(page.getByRole("textbox")).toHaveFocus();
      expect(editor.getSelectedText()).toBe("Select me");
    });

    it("Enter focuses the first enabled toolbar control", async ({
      setupEditor,
      page,
      pressKey,
    }) => {
      await setupEditor({
        props: { formattingToolbar: false },
        children: (
          <FormattingToolbar>
            <button disabled>Unavailable</button>
            <button>First action</button>
            <button>Second action</button>
          </FormattingToolbar>
        ),
      });
      const toolbar = page.getByRole("toolbar");
      toolbar.element().focus();
      await pressKey("Enter");
      await expect
        .element(toolbar.getByRole("button", { name: "First action" }))
        .toHaveFocus();
    });

    it("Escape returns focus from a toolbar control to the toolbar", async ({
      setupEditor,
      selectText,
      pressKey,
      page,
    }) => {
      const { editor } = await setupEditor({
        props: {
          sideMenu: false,
          portalElements: { formattingToolbar: document.body },
        },
        initialContent: [{ type: "paragraph", content: "Select me" }],
      });
      editor.focus();
      selectText(editor, "Select me");
      const toolbar = page.getByRole("toolbar");
      await expect.element(toolbar).toBeVisible();
      toolbar.getByRole("button").first().element().focus();

      await pressKey("Escape");
      await expect.element(toolbar).toHaveFocus();
    });

    it.for(["ArrowDown", "ArrowUp"] as const)(
      "opens text-toolbar popups with %s and closes them on Escape without dismissing the toolbar",
      async (key, { setupEditor, selectText, pressKey, page }) => {
        const { editor } = await setupEditor({
          initialContent: [{ type: "paragraph", content: "Select me" }],
          props: { sideMenu: false },
        });
        editor.focus();
        selectText(editor, "Select me");
        const toolbar = page.getByRole("toolbar");
        await expect.element(toolbar).toBeVisible();

        const popups = [
          {
            name: editor.dictionary.slash_menu.paragraph.title,
            role: "menu" as const,
          },
          {
            name: editor.dictionary.formatting_toolbar.colors.tooltip,
            role: "menu" as const,
          },
          {
            name: editor.dictionary.formatting_toolbar.link.tooltip,
            role: "dialog" as const,
          },
        ];

        for (const { name, role } of popups) {
          const trigger = toolbar.getByRole("button", { name, exact: true });
          trigger.element().focus();

          await pressKey(key);

          const popup = page.getByRole(role);
          await expect.element(popup).toBeVisible();
          await expect
            .poll(() => popup.element().contains(document.activeElement))
            .toBe(true);

          await pressKey("Escape");

          await expect.element(popup).not.toBeInTheDocument();
          await expect.element(toolbar).toBeVisible();
          await expect.element(trigger).toHaveFocus();
        }
      },
    );

    it.for(["ArrowDown", "ArrowUp"] as const)(
      "opens file-toolbar popovers with %s and closes them on Escape without dismissing the toolbar",
      async (key, { setupEditor, pressKey, page }) => {
        const { editor } = await setupEditor({
          initialContent: [
            {
              type: "image",
              props: {
                url: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='200' height='100'/>",
              },
            },
          ],
          props: { sideMenu: false },
        });
        await page.getByRole("img").click();
        const toolbar = page.getByRole("toolbar");
        await expect.element(toolbar).toBeVisible();

        const popovers = [
          editor.dictionary.formatting_toolbar.file_caption.tooltip,
          editor.dictionary.formatting_toolbar.file_replace.tooltip["image"],
          editor.dictionary.formatting_toolbar.file_rename.tooltip["image"],
        ];

        for (const name of popovers) {
          const trigger = toolbar.getByRole("button", { name, exact: true });
          trigger.element().focus();

          await pressKey(key);

          const dialog = page.getByRole("dialog");
          await expect.element(dialog).toBeVisible();
          await expect
            .poll(() => dialog.element().contains(document.activeElement))
            .toBe(true);

          await pressKey("Escape");

          await expect.element(dialog).not.toBeInTheDocument();
          await expect.element(toolbar).toBeVisible();
          await expect.element(trigger).toHaveFocus();
        }
      },
    );

    it("Home and End jump to the first and last enabled controls", async ({
      setupEditor,
      selectText,
      pressKey,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [{ type: "paragraph", content: "Select me" }],
        props: { formattingToolbar: false },
        children: <FormattingToolbar />,
      });
      selectText(editor, "Select me");
      const toolbar = page.getByRole("toolbar");
      const first = toolbar.getByRole("button", {
        name: editor.dictionary.slash_menu.paragraph.title,
        exact: true,
      });
      const last = toolbar.getByRole("button", {
        name: editor.dictionary.formatting_toolbar.link.tooltip,
        exact: true,
      });
      await expect.element(first).toBeVisible();
      first.element().focus();

      await pressKey("End");
      await expect.element(last).toHaveFocus();

      await pressKey("Home");
      await expect.element(first).toHaveFocus();
    });

    it("reverses ArrowLeft and ArrowRight in RTL", async ({
      setupEditor,
      selectText,
      pressKey,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [{ type: "paragraph", content: "Select me" }],
        props: {
          formattingToolbar: false,
          sideMenu: false,
          style: { direction: "rtl" },
        },
        children: <FormattingToolbar />,
      });
      selectText(editor, "Select me");
      const toolbar = page.getByRole("toolbar");
      const paragraph = toolbar.getByRole("button", {
        name: editor.dictionary.slash_menu.paragraph.title,
        exact: true,
      });
      const bold = toolbar.getByRole("button", {
        name: editor.dictionary.formatting_toolbar.bold.tooltip,
        exact: true,
      });
      const link = toolbar.getByRole("button", {
        name: editor.dictionary.formatting_toolbar.link.tooltip,
        exact: true,
      });

      editor.focus();
      await pressKey("F6");
      await pressKey("Enter");
      await expect.element(paragraph).toHaveFocus();

      await pressKey("ArrowLeft");
      await expect.element(bold).toHaveFocus();

      await pressKey("ArrowRight");
      await expect.element(paragraph).toHaveFocus();

      await pressKey("ArrowRight");
      await expect.element(link).toHaveFocus();
    });

    it("navigates forward with ArrowRight through the default controls for Parent and wraps", async ({
      setupEditor,
      selectText,
      pressKey,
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
      const firstControl = toolbar.getByRole("button").first();
      await expect.element(firstControl).toBeVisible();
      toolbar.element().focus();
      await pressKey("Enter");
      await expect.element(firstControl).toHaveFocus();
      const sequence = [readAriaSnapshot(firstControl)];

      await arrowUntil(page, pressKey, async (active) => {
        await expect.element(active).toBeEnabled();
        sequence.push(readAriaSnapshot(active));
        return (
          active.element() === toolbar.getByRole("button").last().element()
        );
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
      await pressKey("ArrowRight");
      await expect.element(firstControl).toHaveFocus();
    });

    it("navigates forward with ArrowRight through the default controls for Child and wraps", async ({
      setupEditor,
      selectText,
      pressKey,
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
      const firstControl = toolbar.getByRole("button").first();
      await expect.element(firstControl).toBeVisible();
      toolbar.element().focus();
      await pressKey("Enter");
      await expect.element(firstControl).toHaveFocus();
      const sequence = [readAriaSnapshot(firstControl)];

      await arrowUntil(page, pressKey, async (active) => {
        await expect.element(active).toBeEnabled();
        sequence.push(readAriaSnapshot(active));
        return (
          active.element() === toolbar.getByRole("button").last().element()
        );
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
      await pressKey("ArrowRight");
      await expect.element(firstControl).toHaveFocus();
    });

    it("navigates forward with ArrowRight through the default controls for Sibling and wraps", async ({
      setupEditor,
      selectText,
      pressKey,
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
      const firstControl = toolbar.getByRole("button").first();
      await expect.element(firstControl).toBeVisible();
      toolbar.element().focus();
      await pressKey("Enter");
      await expect.element(firstControl).toHaveFocus();
      const sequence = [readAriaSnapshot(firstControl)];

      await arrowUntil(page, pressKey, async (active) => {
        await expect.element(active).toBeEnabled();
        sequence.push(readAriaSnapshot(active));
        return (
          active.element() === toolbar.getByRole("button").last().element()
        );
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
      await pressKey("ArrowRight");
      await expect.element(firstControl).toHaveFocus();
    });

    it("navigates backward with ArrowLeft through the default controls for Parent and wraps", async ({
      setupEditor,
      selectText,
      pressKey,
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
      const sequence = [readAriaSnapshot(lastControl)];

      await arrowUntil(
        page,
        pressKey,
        async (active) => {
          await expect.element(active).toBeEnabled();
          sequence.push(readAriaSnapshot(active));
          return (
            active.element() === toolbar.getByRole("button").first().element()
          );
        },
        "backward",
      );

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
      await pressKey("ArrowLeft");
      await expect.element(toolbar.getByRole("button").last()).toHaveFocus();
    });

    it("navigates backward with ArrowLeft through the default controls for Child and wraps", async ({
      setupEditor,
      selectText,
      pressKey,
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
      const sequence = [readAriaSnapshot(lastControl)];

      await arrowUntil(
        page,
        pressKey,
        async (active) => {
          await expect.element(active).toBeEnabled();
          sequence.push(readAriaSnapshot(active));
          return (
            active.element() === toolbar.getByRole("button").first().element()
          );
        },
        "backward",
      );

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
      await pressKey("ArrowLeft");
      await expect.element(toolbar.getByRole("button").last()).toHaveFocus();
    });

    it("navigates backward with ArrowLeft through the default controls for Sibling and wraps", async ({
      setupEditor,
      selectText,
      pressKey,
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
      const sequence = [readAriaSnapshot(lastControl)];

      await arrowUntil(
        page,
        pressKey,
        async (active) => {
          await expect.element(active).toBeEnabled();
          sequence.push(readAriaSnapshot(active));
          return (
            active.element() === toolbar.getByRole("button").first().element()
          );
        },
        "backward",
      );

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
      await pressKey("ArrowLeft");
      await expect.element(toolbar.getByRole("button").last()).toHaveFocus();
    });

    it("uses the theme focus ring color on toolbar items without clipping inside the toolbar", async ({
      setupEditor,
      selectText,
      pressKey,
      page,
    }) => {
      const focusRingColor = "rgb(255, 0, 128)";
      const { editor } = await setupEditor({
        initialContent: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "Bold", styles: { bold: true } }],
          },
        ],
        props: {
          formattingToolbar: false,
          sideMenu: false,
          theme: { focusRing: { color: focusRingColor } },
        },
        children: <FormattingToolbar />,
      });
      editor.focus();
      selectText(editor, "Bold");

      const toolbar = page.getByRole("toolbar");
      const paragraph = toolbar.getByRole("button", {
        name: editor.dictionary.slash_menu.paragraph.title,
        exact: true,
      });
      const bold = toolbar.getByRole("button", {
        name: editor.dictionary.formatting_toolbar.bold.tooltip,
        exact: true,
      });
      await expect.element(paragraph).toBeVisible();

      await pressKey("F6");
      await expect.element(toolbar).toHaveFocus();
      expect(toolbar.element().matches(":focus-visible")).toBe(true);
      expect(getComputedStyle(toolbar.element()).outlineStyle).toBe("solid");
      expect(getComputedStyle(toolbar.element()).outlineColor).toBe(
        focusRingColor,
      );

      await pressKey("Enter");
      await expect.element(paragraph).toHaveFocus();

      function assertUnclippedFocusRing(target: Locator) {
        const buttonEl = target.element();
        const toolbarEl = toolbar.element();
        const buttonStyle = getComputedStyle(buttonEl);
        const toolbarStyle = getComputedStyle(toolbarEl);
        const outlineWidth = Number.parseFloat(buttonStyle.outlineWidth);
        const outlineOffset = Number.parseFloat(buttonStyle.outlineOffset);
        expect(buttonEl.matches(":focus-visible")).toBe(true);
        expect(buttonStyle.outlineStyle).toBe("solid");
        expect(buttonStyle.outlineColor).toBe(focusRingColor);
        expect(outlineWidth).toBeGreaterThan(0);

        // Chrome clips `.bn-toolbar` overflow at the toolbar's padding box.
        const toolbarRect = toolbarEl.getBoundingClientRect();
        const buttonRect = buttonEl.getBoundingClientRect();
        const extent = outlineWidth + outlineOffset;
        expect(buttonRect.left - extent).toBeGreaterThanOrEqual(
          toolbarRect.left + Number.parseFloat(toolbarStyle.borderLeftWidth),
        );
        expect(buttonRect.right + extent).toBeLessThanOrEqual(
          toolbarRect.right - Number.parseFloat(toolbarStyle.borderRightWidth),
        );
        expect(buttonRect.top - extent).toBeGreaterThanOrEqual(
          toolbarRect.top + Number.parseFloat(toolbarStyle.borderTopWidth),
        );
        expect(buttonRect.bottom + extent).toBeLessThanOrEqual(
          toolbarRect.bottom -
            Number.parseFloat(toolbarStyle.borderBottomWidth),
        );
      }

      assertUnclippedFocusRing(paragraph);

      await pressKey("ArrowRight");
      await expect.element(bold).toHaveFocus();
      await expect.element(bold).toHaveAttribute("data-selected");
      assertUnclippedFocusRing(bold);
    });
  });
});
