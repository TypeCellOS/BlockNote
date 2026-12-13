import type { BlockNoteEditor } from "@blocknote/core";
import { describe, expect, type TestContext } from "vite-plus/test";

import type { SetupEditor } from "../../../../../../tests/src/commands/browser/setupEditor.js";
import { textsOf } from "../../../testUtil.js";
import {
  lastRequestTexts,
  modelWithOpenStream,
  type textAnswer,
} from "../../../testUtilChat.js";
import {
  aiEditorOptions,
  aiMenuOf,
  aiTexts,
  oneChange,
  setupMenu,
  shownSelection,
  viewProps,
} from "../../../testUtilUI.js";
import {
  yjsAgentChat,
  yjsDocuments,
  yjsEditorOptions,
} from "../../../testUtilYjs.js";
import { AIMenuExtension } from "../../AIMenuExtension.js";
import { AIMenuController } from "./AIMenuController.js";

// The AI menu at a block of an editor with the document agent. The tests
// run on each of the two displays of the proposal mode (see
// `testUtilDisplay.ts`). One integration test uses the Yjs 14 mode.

/** The known axe violation of the menu: its list box has no name. */
const UNNAMED_LISTBOX = {
  id: "aria-input-field-name",
  nodes: [{ target: ["#ai-suggestion-menu"] }],
};

/** An editor of the Yjs 14 mode with the AI menu, and the chat of its agent. */
async function setupYjsMenu(
  {
    setupEditor,
    onTestFinished,
  }: {
    setupEditor: SetupEditor;
    onTestFinished: TestContext["onTestFinished"];
  },
  answers: ReturnType<typeof textAnswer>[],
) {
  const options = yjsEditorOptions(onTestFinished, await yjsDocuments());
  // One chat for the editor, as an app has it. The view makes it at its
  // first render: the chat needs the agent of the editor.
  let agentChat: ReturnType<typeof yjsAgentChat> | undefined;
  const { editor } = await setupEditor({
    ...options,
    extensions: [...(options.extensions ?? []), AIMenuExtension()],
    dictionary: aiEditorOptions().dictionary,
    props: viewProps,
    children: ({ editor }: { editor: BlockNoteEditor<any, any, any> }) => {
      agentChat ??= yjsAgentChat(editor, answers);
      return <AIMenuController chat={agentChat.chat} />;
    },
  });
  if (agentChat === undefined) {
    throw new Error("The view of the editor did not render");
  }
  return { editor, menu: aiMenuOf(editor), ...agentChat };
}

describe("AIMenuController", () => {
  describe("integration", () => {
    it("sends a request about the selection with an item, stays open during the review, and closes after a decision on all changes", async ({
      setupEditor,
      selectText,
      page,
    }) => {
      const { editor, model, menu } = await setupMenu(setupEditor, oneChange());
      editor.focus();
      selectText(editor, "Second paragraph.");
      menu.openAIMenuAtSelection();

      await page
        .getByRole("option", {
          name: aiTexts.ai_default_commands.fix_spelling.title,
        })
        .click();

      const accept = page.getByRole("option", {
        name: aiTexts.ai_menu.actions.accept.title,
      });
      await expect.element(accept).toBeVisible();
      // The selection, the request, then the read of the editor.
      const [selection, request] = lastRequestTexts(model);
      expect(selection).toContain('The selected text: "Second paragraph."');
      expect(request).toBe(
        "Fix the spelling and the grammar of the selected text. Change nothing else.",
      );

      await accept.click();

      await expect.element(accept).not.toBeInTheDocument();
      expect(textsOf(editor.document)).toEqual([
        "Title",
        "First paragraph.",
        "Second text.",
      ]);
      expect(editor.isEditable).toBe(true);
    });

    it("shows the selection of the editor while the user writes a request, and not over the changes of the review", async ({
      setupEditor,
      selectText,
      page,
    }) => {
      const { editor, menu } = await setupMenu(setupEditor, oneChange());
      editor.focus();
      selectText(editor, "Second paragraph.");

      menu.openAIMenuAtSelection();

      await expect.poll(() => shownSelection(editor)).toBe("Second paragraph.");
      await page
        .getByRole("option", {
          name: aiTexts.ai_default_commands.simplify.title,
        })
        .click();
      await expect
        .element(
          page.getByRole("option", {
            name: aiTexts.ai_menu.actions.revert.title,
          }),
        )
        .toBeVisible();
      expect(shownSelection(editor)).toBe("");
    });

    it("keeps the editor read-only while the menu is open, and gives it back at the close", async ({
      setupEditor,
    }) => {
      const { editor, menu } = await setupMenu(setupEditor, oneChange());
      editor.setTextCursorPosition("p1", "end");

      menu.openAIMenuAtSelection();
      expect(editor.isEditable).toBe(false);

      menu.closeAIMenu();
      expect(editor.isEditable).toBe(true);
    });

    it("works with the extension of the Yjs 14 mode: sends a request about the selection, moves below the last change during the review, and closes after an accept of all changes", async ({
      setupEditor,
      onTestFinished,
      selectText,
      page,
    }) => {
      // The model changes the second paragraph.
      const { editor, menu, model } = await setupYjsMenu(
        { setupEditor, onTestFinished },
        oneChange(),
      );
      editor.focus();
      selectText(editor, "Title");
      menu.openAIMenuAtSelection();
      expect(menu.store.state.aiMenuState).toEqual({ blockId: "title" });

      await page
        .getByRole("option", {
          name: aiTexts.ai_default_commands.fix_spelling.title,
        })
        .click();

      const accept = page.getByRole("option", {
        name: aiTexts.ai_menu.actions.accept.title,
      });
      await expect.element(accept).toBeVisible();
      const [selection, request] = lastRequestTexts(model);
      expect(selection).toContain('The selected text: "Title"');
      expect(request).toBe(
        "Fix the spelling and the grammar of the selected text. Change nothing else.",
      );
      expect(menu.store.state.aiMenuState).toEqual({ blockId: "p2" });

      await accept.click();

      await expect.element(accept).not.toBeInTheDocument();
      expect(menu.store.state.aiMenuState).toBe("closed");
      expect(textsOf(editor.document)).toEqual([
        "Title",
        "First paragraph.",
        "Second text.",
      ]);
      expect(editor.isEditable).toBe(true);
    });
  });

  describe("aria", () => {
    it("gives the items of a selection as a list box, with the first item selected", async ({
      setupEditor,
      selectText,
      page,
    }) => {
      const { editor, menu } = await setupMenu(setupEditor, oneChange());
      editor.focus();
      selectText(editor, "Second paragraph.");

      menu.openAIMenuAtSelection();

      await expect.element(page.getByRole("listbox"))
        .toMatchAriaInlineSnapshot(`
        - listbox:
          - option "Improve Writing" [selected]:
            - img
            - paragraph: Improve Writing
          - option "Fix Spelling":
            - img
            - paragraph: Fix Spelling
          - option "Translate…":
            - img
            - paragraph: Translate…
          - option "Simplify":
            - img
            - paragraph: Simplify
      `);
    });
  });

  describe("axe", () => {
    // The list box of the menu has no name: the `SuggestionMenu.Root` of the
    // components context has no prop for one, also for the menu of xl-ai on
    // main. Assert this known violation precisely so additional failures
    // still fail.
    it("has only the known violation while the user writes a request and during the review", async ({
      setupEditor,
      selectText,
      page,
      runAxe,
    }) => {
      const { editor, menu } = await setupMenu(setupEditor, oneChange());
      editor.focus();
      selectText(editor, "Second paragraph.");
      menu.openAIMenuAtSelection();
      const listbox = page.getByRole("listbox");
      await expect.element(listbox).toBeVisible();

      const atInput = await runAxe(listbox);
      expect(atInput.violations).toMatchObject([UNNAMED_LISTBOX]);

      await page
        .getByRole("option", {
          name: aiTexts.ai_default_commands.simplify.title,
        })
        .click();
      await expect
        .element(
          page.getByRole("option", {
            name: aiTexts.ai_menu.actions.accept.title,
          }),
        )
        .toBeVisible();
      const atReview = await runAxe(listbox);
      expect(atReview.violations).toMatchObject([UNNAMED_LISTBOX]);
    });
  });

  describe("keyboard", () => {
    it("closes with Escape while the user writes a request, and gives the focus to the editor", async ({
      setupEditor,
      selectText,
      pressKey,
      page,
    }) => {
      const { editor, menu } = await setupMenu(setupEditor, oneChange());
      editor.focus();
      selectText(editor, "Second paragraph.");
      menu.openAIMenuAtSelection();
      const field = page.getByRole("textbox", {
        name: aiTexts.ai_menu.input_placeholder,
      });
      await expect.element(field).toHaveFocus();

      await pressKey("Escape");

      await expect.element(field).not.toBeInTheDocument();
      await expect
        .element(page.elementLocator(editor.domElement!))
        .toHaveFocus();
    });

    it.for(["Escape", "a click outside the menu"] as const)(
      "does not close with %s during a run: the button Stop stays in reach",
      async (dismiss, { setupEditor, selectText, pressKey, page }) => {
        const stream = modelWithOpenStream();
        const { editor, menu } = await setupMenu(setupEditor, stream.doStream);
        editor.focus();
        selectText(editor, "Second paragraph.");
        menu.openAIMenuAtSelection();
        await page
          .getByRole("option", {
            name: aiTexts.ai_default_commands.simplify.title,
          })
          .click();
        // The run has no change yet: the editor shows no review.
        const stop = page.getByRole("button", {
          name: aiTexts.ai_menu.actions.stop.title,
        });
        await expect.element(stop).toBeVisible();

        if (dismiss === "Escape") {
          await pressKey("Escape");
        } else {
          await page.getByText("Title").click();
        }

        // The state, not only the DOM: a menu that closes stays in the DOM
        // for a short time.
        expect(menu.store.state.aiMenuState).not.toBe("closed");
        await expect.element(stop).toBeVisible();
        // The stop ends the run, and the stream of the model with it.
        await stop.click();
        await expect
          .element(
            page.getByRole("textbox", {
              name: aiTexts.ai_menu.input_placeholder,
            }),
          )
          .toBeVisible();
      },
    );

    it("does not close with Escape during the review: the user decides on the changes first", async ({
      setupEditor,
      selectText,
      pressKey,
      page,
    }) => {
      const { editor, menu } = await setupMenu(setupEditor, oneChange());
      editor.focus();
      selectText(editor, "Second paragraph.");
      menu.openAIMenuAtSelection();
      await page
        .getByRole("option", {
          name: aiTexts.ai_default_commands.simplify.title,
        })
        .click();
      const accept = page.getByRole("option", {
        name: aiTexts.ai_menu.actions.accept.title,
      });
      await expect.element(accept).toBeVisible();

      await pressKey("Escape");

      await expect.element(accept).toBeVisible();
    });
  });
});
