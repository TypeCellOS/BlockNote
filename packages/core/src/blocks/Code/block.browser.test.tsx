import { describe, expect } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { SuggestionMenu } from "../../extensions/SuggestionMenu/SuggestionMenu.js";
import { BlockNoteSchema } from "../BlockNoteSchema.js";
import type { CodeBlockOptions } from "./CodeBlockOptions.js";
import { createCodeBlockSpec } from "./block.js";

const schema = BlockNoteSchema.create().extend({
  blockSpecs: {
    codeBlock: createCodeBlockSpec({
      defaultLanguage: "javascript",
      supportedLanguages: {
        javascript: { name: "JavaScript", aliases: ["js"] },
        shellscript: { name: "Shell", aliases: ["sh"] },
        text: { name: "Plain Text" },
      },
    }),
  },
});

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

// Code editing shortcuts and input rules are covered in block.test.ts.
describe("Code", () => {
  describe("unit", () => {
    it.for([
      ["sh", "shellscript"],
      ["Shell", "shellscript"],
      ["go", "javascript"],
    ] as const)(
      "mounts a block stored as %s and shows %s",
      async ([language, selectedLanguage], { setupEditor }) => {
        const { editor } = await setupEditor({
          schema,
          initialContent: [
            { type: "codeBlock", props: { language }, content: "echo hello" },
          ],
          props,
        });

        expect(editor.domElement?.querySelector("select")?.value).toBe(
          selectedLanguage,
        );
        expect(editor.domElement?.querySelector("pre code")?.textContent).toBe(
          "echo hello",
        );
        expect(editor.document[0]).toMatchObject({ props: { language } });
      },
    );

    it("shows a plain-text fallback if the picker has no default or plain-text option", async ({
      setupEditor,
    }) => {
      const schema = BlockNoteSchema.create().extend({
        blockSpecs: {
          codeBlock: createCodeBlockSpec({
            supportedLanguages: {
              javascript: { name: "JavaScript" },
              shellscript: { name: "Shell" },
            },
          }),
        },
      });
      const { editor } = await setupEditor({
        schema,
        initialContent: [
          {
            type: "codeBlock",
            props: { language: "go" },
            content: "package main",
          },
        ],
        props,
      });

      expect(
        editor.domElement?.querySelector("select")?.selectedOptions[0],
      ).toMatchObject({
        text: "Plain Text",
        disabled: true,
      });
    });
    it.for<CodeBlockOptions["supportedLanguages"]>([
      undefined,
      {},
      { javascript: { name: "JavaScript" } },
    ])(
      "omits the picker when fewer than two languages are configured (%j)",
      async (supportedLanguages, { setupEditor, page }) => {
        const schema = BlockNoteSchema.create().extend({
          blockSpecs: {
            codeBlock: createCodeBlockSpec({ supportedLanguages }),
          },
        });
        const { editor } = await setupEditor({
          schema,
          initialContent: [
            {
              id: "code",
              type: "codeBlock",
              props: { language: "javascript" },
              content: "const a = 1;\nconsole.log(a);",
            },
          ],
          props,
        });
        await expect
          .element(
            page
              .getByRole("combobox")
              .filter({ hasText: /JavaScript|Plain Text/ }),
          )
          .not.toBeInTheDocument();
        expect(editor.domElement?.querySelector("pre code")?.textContent).toBe(
          "const a = 1;\nconsole.log(a);",
        );
      },
    );

    it("reflects language and content updates", async ({
      setupEditor,
      page,
    }) => {
      const { editor } = await setupEditor({
        schema,
        initialContent: [
          {
            id: "code",
            type: "codeBlock",
            props: { language: "javascript" },
            content: "const a = 1;\nconsole.log(a);",
          },
        ],
        props,
      });
      editor.updateBlock("code", {
        props: { language: "sh" },
        content: "echo updated",
      });
      await expect
        .element(page.getByRole("combobox").filter({ hasText: "JavaScript" }))
        .toHaveValue("shellscript");
      expect(editor.domElement?.querySelector("pre code")?.textContent).toBe(
        "echo updated",
      );
    });

    it("disables the picker in read-only mode", async ({
      setupEditor,
      page,
    }) => {
      await setupEditor({
        schema,
        initialContent: [
          {
            id: "code",
            type: "codeBlock",
            props: { language: "javascript" },
            content: "const a = 1;\nconsole.log(a);",
          },
        ],
        props: { ...props, editable: false },
      });
      await expect
        .element(page.getByRole("combobox").filter({ hasText: "JavaScript" }))
        .toBeDisabled();
    });

    it("updates picker availability when editability changes", async ({
      setupEditor,
      page,
    }) => {
      const { rerender } = await setupEditor({
        schema,
        initialContent: [
          {
            id: "code",
            type: "codeBlock",
            props: { language: "javascript" },
            content: "const a = 1;\nconsole.log(a);",
          },
        ],
        props,
      });
      const picker = page
        .getByRole("combobox")
        .filter({ hasText: "JavaScript" });
      await expect.element(picker).toBeEnabled();
      rerender({ editable: false });
      await expect.element(picker).toBeDisabled();
      rerender({ editable: true });
      await expect.element(picker).toBeEnabled();
    });
  });
  describe("integration", () => {
    it("opens the slash menu before leading code without a keypress", async ({
      setupEditor,
    }) => {
      const { editor } = await setupEditor({
        mountType: "dom",
        initialContent: [
          { id: "code", type: "codeBlock", content: "let x = 1;" },
        ],
      });
      const menu = editor.getExtension(SuggestionMenu)!;
      menu.addSuggestionMenu({ triggerCharacter: "/" });
      const before = editor.document;
      editor.setTextCursorPosition("code", "start");
      editor.focus();

      await userEvent.keyboard("{ArrowUp}");
      const input = new InputEvent("beforeinput", {
        bubbles: true,
        cancelable: true,
        inputType: "insertText",
        data: "/",
      });
      editor.domElement!.dispatchEvent(input);

      expect(input.defaultPrevented).toBe(true);
      await expect
        .poll(() => menu.store.state)
        .toMatchObject({
          show: true,
          triggerCharacter: "/",
        });
      expect(editor.document).toEqual([
        expect.objectContaining({
          id: expect.any(String),
          type: "paragraph",
          content: [{ type: "text", text: "/", styles: {} }],
        }),
        ...before,
      ]);
      expect(editor.document[0].id).not.toBe("code");
      expect(editor.undo()).toBe(true);
      expect(editor.document).toEqual(before);
    });

    it.for(["js", "go"])(
      "renders a pasted %s fence and keeps its original language",
      async (language, { setupEditor }) => {
        const { editor } = await setupEditor({ schema, props });

        editor.pasteMarkdown(`\`\`\`${language}\nconst a = 1;\n\`\`\``);

        expect(editor.domElement?.querySelector("select")?.value).toBe(
          "javascript",
        );
        expect(editor.document).toContainEqual(
          expect.objectContaining({ type: "codeBlock", props: { language } }),
        );
      },
    );

    it("changes only the target language, preserving code and neighboring blocks", async ({
      setupEditor,
      page,
    }) => {
      const { editor } = await setupEditor({
        schema,
        initialContent: [
          { id: "before", type: "paragraph", content: "Before" },
          {
            id: "code",
            type: "codeBlock",
            props: { language: "javascript" },
            content: "const a = 1;\nconsole.log(a);",
          },
          {
            id: "other-code",
            type: "codeBlock",
            content: "echo other",
            props: { language: "shellscript" },
          },
          { id: "after", type: "paragraph", content: "After" },
        ],
        props,
      });
      const before = editor.document;
      await page
        .getByRole("combobox")
        .filter({ hasText: "JavaScript" })
        .first()
        .selectOptions("shellscript");
      expect(editor.document).toEqual(
        before.map((block) =>
          block.id === "code"
            ? { ...block, props: { ...block.props, language: "shellscript" } }
            : block,
        ),
      );
      await expect
        .element(
          page.getByRole("combobox").filter({ hasText: "JavaScript" }).first(),
        )
        .toHaveValue("shellscript");
    });

    it("does not change read-only code when the picker is clicked", async ({
      setupEditor,
      page,
    }) => {
      const { editor } = await setupEditor({
        schema,
        initialContent: [
          {
            id: "code",
            type: "codeBlock",
            props: { language: "javascript" },
            content: "const a = 1;\nconsole.log(a);",
          },
        ],
        props: { ...props, editable: false },
      });
      const before = editor.document;
      await page
        .getByRole("combobox")
        .filter({ hasText: "JavaScript" })
        .click({ force: true });
      expect(editor.document).toEqual(before);
      await expect
        .element(page.getByRole("combobox").filter({ hasText: "JavaScript" }))
        .toHaveValue("javascript");
    });
  });
  describe("aria", () => {
    // TODO: createLanguageSelect does not label the select.
    it.fails("gives the language picker an accessible name", async ({
      setupEditor,
      page,
    }) => {
      await setupEditor({
        schema,
        initialContent: [
          {
            id: "code",
            type: "codeBlock",
            props: { language: "javascript" },
            content: "const a = 1;\nconsole.log(a);",
          },
        ],
        props,
      });
      await expect
        .element(page.getByRole("combobox").filter({ hasText: "JavaScript" }))
        .toHaveAccessibleName(/language/i);
    });

    it.for([true, false])(
      "exposes language names and the selected option with editable=%s",
      async (editable, { setupEditor, page }) => {
        await setupEditor({
          schema,
          initialContent: [
            {
              id: "code",
              type: "codeBlock",
              props: { language: "javascript" },
              content: "const a = 1;\nconsole.log(a);",
            },
          ],
          props: { ...props, editable },
        });
        const picker = page
          .getByRole("combobox")
          .filter({ hasText: "JavaScript" });
        await expect.element(picker.getByRole("option")).toHaveLength(3);
        await expect
          .element(
            picker.getByRole("option", { name: "JavaScript", exact: true }),
          )
          .toHaveProperty("selected", true);
        for (const name of ["Shell", "Plain Text"]) {
          await expect
            .element(picker.getByRole("option", { name, exact: true }))
            .toHaveProperty("selected", false);
        }
        await expect.element(picker).toHaveProperty("disabled", !editable);
      },
    );
  });
  describe("axe", () => {
    it("checks code without a language picker", async ({
      setupEditor,
      page,
      runAxe,
    }) => {
      const schema = BlockNoteSchema.create().extend({
        blockSpecs: { codeBlock: createCodeBlockSpec() },
      });
      await setupEditor({
        schema,
        initialContent: [
          {
            id: "code",
            type: "codeBlock",
            props: { language: "javascript" },
            content: "const a = 1;\nconsole.log(a);",
          },
        ],
        props,
        domAttributes: { editor: { "aria-label": "Document" } },
      });
      expect((await runAxe(page.getByRole("textbox"))).violations).toEqual([]);
    });
    // TODO: The picker has no accessible name; the editable target is also
    // only 15px high in Chromium, below the 24px minimum.
    it.fails.for([true, false])(
      "checks the code block and language picker with editable=%s",
      async (editable, { setupEditor, page, runAxe }) => {
        await setupEditor({
          schema,
          initialContent: [
            {
              id: "code",
              type: "codeBlock",
              props: { language: "javascript" },
              content: "const a = 1;\nconsole.log(a);",
            },
          ],
          props: { ...props, editable },
          domAttributes: { editor: { "aria-label": "Document" } },
        });
        const document = page.getByRole(editable ? "textbox" : "document");
        await expect.element(document).toBeVisible();
        expect((await runAxe(document)).violations).toEqual([]);
        await page
          .getByRole("combobox")
          .filter({ hasText: "JavaScript" })
          .hover();
        expect((await runAxe(document)).violations).toEqual([]);
      },
    );
  });
  describe("keyboard", () => {
    it.for([
      ["Intro", "Intro"],
      ["标题", "标题"],
      ["{Enter}", "Intro"],
      ["{Shift>}{Enter}{/Shift}", "Intro"],
    ] as const)(
      "inserts text above a leading code block with ArrowUp then %s",
      async ([keys, text], { setupEditor }) => {
        const { editor } = await setupEditor({
          mountType: "dom",
          initialContent: [
            { id: "code", type: "codeBlock", content: "let x = 1;" },
          ],
        });
        const before = editor.document;
        editor.setTextCursorPosition("code", "start");
        editor.focus();

        await userEvent.keyboard("{ArrowUp}");
        expect(editor.document).toEqual(before);
        await userEvent.keyboard(keys);

        if (keys.includes("{Enter}")) {
          expect(editor.document).toEqual([
            expect.objectContaining({ type: "paragraph", content: [] }),
            ...before,
          ]);
          await userEvent.keyboard(text);
        }

        expect(editor.document).toEqual([
          expect.objectContaining({
            id: expect.any(String),
            type: "paragraph",
            content: [{ type: "text", text, styles: {} }],
          }),
          ...before,
        ]);
        expect(editor.document[0].id).not.toBe("code");
      },
    );

    it("reaches the picker from after the editor, reveals it, and tabs out", async ({
      setupEditor,
      page,
      pressKey,
    }) => {
      await setupEditor({
        schema,
        initialContent: [
          {
            id: "code",
            type: "codeBlock",
            props: { language: "javascript" },
            content: "const a = 1;\nconsole.log(a);",
          },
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
      const after = page.getByRole("button", {
        name: "After editor",
        exact: true,
      });
      const picker = page
        .getByRole("combobox")
        .filter({ hasText: "JavaScript" });
      after.element().focus();
      await pressKey("Shift+Tab");
      await expect.element(picker).toHaveFocus();
      await expect
        .poll(() => Number(getComputedStyle(picker.element()).opacity))
        .toBeGreaterThan(0);
      await pressKey("Tab");
      await expect.element(after).toHaveFocus();
    });
    // TODO: Tab is consumed by code indentation before reaching the picker.
    it.fails("allows forward and backward traversal through the picker and exit", async ({
      setupEditor,
      page,
      focusUntil,
      pressKey,
    }) => {
      await setupEditor({
        schema,
        initialContent: [
          {
            id: "code",
            type: "codeBlock",
            props: { language: "javascript" },
            content: "const a = 1;\nconsole.log(a);",
          },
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
      const before = page.getByRole("button", {
        name: "Before editor",
        exact: true,
      });
      const after = page.getByRole("button", {
        name: "After editor",
        exact: true,
      });
      const picker = page
        .getByRole("combobox")
        .filter({ hasText: "JavaScript" });
      before.element().focus();
      await focusUntil(picker);
      await expect.element(picker).toHaveFocus();
      await expect
        .poll(() => Number(getComputedStyle(picker.element()).opacity))
        .toBeGreaterThan(0);
      await pressKey("Tab");
      await expect.element(after).toHaveFocus();
      await pressKey("Shift+Tab");
      await expect.element(picker).toHaveFocus();
      await focusUntil(before, "backward");
      await expect.element(before).toHaveFocus();
    });

    // TODO: Block.css removes the select outline, including keyboard focus.
    it.fails("shows a visible keyboard focus indicator", async ({
      setupEditor,
      page,
      focusUntil,
      captureFocusOutline,
    }) => {
      await setupEditor({
        schema,
        initialContent: [
          {
            id: "code",
            type: "codeBlock",
            props: { language: "javascript" },
            content: "const a = 1;\nconsole.log(a);",
          },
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
      const picker = page
        .getByRole("combobox")
        .filter({ hasText: "JavaScript" });
      const compareOutline = captureFocusOutline(picker);
      page
        .getByRole("button", { name: "After editor", exact: true })
        .element()
        .focus();
      await focusUntil(picker, "backward");
      await compareOutline();
    });

    // TODO: Changing language replaces the select and drops focus to body.
    it.fails("selects a language with the keyboard and keeps focus on the picker", async ({
      setupEditor,
      page,
      pressKey,
    }) => {
      await setupEditor({
        schema,
        initialContent: [
          {
            id: "code",
            type: "codeBlock",
            props: { language: "javascript" },
            content: "const a = 1;\nconsole.log(a);",
          },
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
      const picker = page
        .getByRole("combobox")
        .filter({ hasText: "JavaScript" });
      page
        .getByRole("button", { name: "After editor", exact: true })
        .element()
        .focus();
      await pressKey("Shift+Tab");
      await expect.element(picker).toHaveFocus();
      // Native select typeahead chooses Shell without relying on OS popup keys.
      await pressKey("s");
      await expect.element(picker).toHaveValue("shellscript");
      await expect.element(picker).toHaveFocus();
    });

    it("skips the disabled picker in read-only mode", async ({
      setupEditor,
      page,
      focusUntil,
    }) => {
      await setupEditor({
        schema,
        initialContent: [
          {
            id: "code",
            type: "codeBlock",
            props: { language: "javascript" },
            content: "const a = 1;\nconsole.log(a);",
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
      const before = page.getByRole("button", {
        name: "Before editor",
        exact: true,
      });
      const after = page.getByRole("button", {
        name: "After editor",
        exact: true,
      });
      before.element().focus();
      await focusUntil(async (active) => {
        await expect
          .element(page.getByRole("combobox").filter({ hasText: "JavaScript" }))
          .not.toHaveFocus();
        return active.element() === after.element();
      });
      await focusUntil(async (active) => {
        await expect
          .element(page.getByRole("combobox").filter({ hasText: "JavaScript" }))
          .not.toHaveFocus();
        return active.element() === before.element();
      }, "backward");
    });
  });
});
