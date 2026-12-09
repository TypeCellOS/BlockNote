import { describe, expect } from "vite-plus/test";

import { testDocument, textsOf } from "../../../testUtil.js";
import {
  type AgentMessage,
  brokenAnswer,
  lastRequestTexts,
  modelWithOpenStream,
  textAnswer,
} from "../../../testUtilChat.js";
import { areasOf, edit } from "../../../testUtilReview.js";
import {
  aiTexts,
  changeThenWait,
  oneChange,
  setupMenu,
} from "../../../testUtilUI.js";
import { AIMenu, type AIMenuProps } from "./AIMenu.js";

// The content of the AI menu: its field and its items for each state of the
// document agent. The menu opens through its extension (see
// `AIMenuController.browser.test.tsx` for the menu at a block). The tests
// run on each of the two displays (see `testUtilDisplay.ts`).

/** The request that "Retry" sends. */
const RETRY_PROMPT = "The last request stopped before its end. Continue it.";

/** The text that the user sent with each request of the chat (the text parts of each message of the user). */
function requestsOf(chat: { messages: AgentMessage[] }): string[] {
  return chat.messages
    .filter((message) => message.role === "user")
    .map((message) =>
      message.parts
        .flatMap((part) => (part.type === "text" ? [part.text] : []))
        .join(""),
    );
}

describe("AIMenu", () => {
  describe("unit", () => {
    it("gives the items for a selected text, and the items for the place of the cursor", async ({
      setupEditor,
      selectText,
      page,
    }) => {
      const { editor, menu } = await setupMenu(setupEditor, oneChange());
      editor.focus();
      selectText(editor, "Second paragraph.");
      menu.openAIMenuAtSelection();
      await expect
        .element(
          page.getByRole("option", {
            name: aiTexts.ai_default_commands.improve_writing.title,
          }),
        )
        .toBeVisible();
      menu.closeAIMenu();
      await expect
        .element(
          page.getByRole("textbox", {
            name: aiTexts.ai_menu.input_placeholder,
          }),
        )
        .not.toBeInTheDocument();

      editor.setTextCursorPosition("p2", "end");
      menu.openAIMenuAtSelection();

      await expect
        .element(
          page.getByRole("option", {
            name: aiTexts.ai_default_commands.continue_writing.title,
          }),
        )
        .toBeVisible();
      await expect
        .element(
          page.getByRole("option", {
            name: aiTexts.ai_default_commands.improve_writing.title,
          }),
        )
        .not.toBeInTheDocument();
    });

    it("filters the items with the text in the field", async ({
      setupEditor,
      selectText,
      page,
    }) => {
      const { editor, menu } = await setupMenu(setupEditor, oneChange());
      editor.focus();
      selectText(editor, "Second paragraph.");
      menu.openAIMenuAtSelection();

      await page
        .getByRole("textbox", { name: aiTexts.ai_menu.input_placeholder })
        .fill("simpl");

      await expect
        .element(page.getByRole("option"))
        .toHaveTextContent(aiTexts.ai_default_commands.simplify.title);
    });
  });

  describe("integration", () => {
    it("sends the text of the field as a request about the place of the cursor", async ({
      setupEditor,
      pressKey,
      page,
    }) => {
      const { editor, model, menu } = await setupMenu(setupEditor, [
        textAnswer("The text is short."),
      ]);
      editor.setTextCursorPosition("p1", "end");
      menu.openAIMenuAtSelection();

      await page
        .getByRole("textbox", { name: aiTexts.ai_menu.input_placeholder })
        .fill("Is the text short?");
      await pressKey("Enter");

      // A run with no change: the menu stays open and shows the answer, in
      // its box between the field and the items.
      const answer = page.getByText("The text is short.");
      await expect.element(answer).toHaveAttribute("role", "status");
      expect(answer.element().nextElementSibling?.id).toBe(
        "ai-suggestion-menu",
      );
      // The selection, the request, then the read of the editor.
      const [cursor, request] = lastRequestTexts(model);
      expect(cursor).toContain("The cursor of the user is in a block");
      expect(request).toBe("Is the text short?");
    });

    it("shows Thinking… and the button Stop from the start of a run, and Editing… from the start of a change until the editor applied it", async ({
      setupEditor,
      pressKey,
      page,
    }) => {
      const stream = modelWithOpenStream();
      const { editor, model, menu, chat, agent } = await setupMenu(
        setupEditor,
        stream.doStream,
      );
      editor.setTextCursorPosition("p2", "end");
      menu.openAIMenuAtSelection();
      await page
        .getByRole("textbox", { name: aiTexts.ai_menu.input_placeholder })
        .fill("Add a sentence.");
      await pressKey("Enter");

      // The sent request is not in the field: the field shows the status.
      const thinking = page.getByRole("textbox", {
        name: aiTexts.ai_menu.status.thinking,
      });
      await expect.element(thinking).toHaveValue("");
      await expect
        .element(
          page.getByRole("button", {
            name: aiTexts.ai_menu.actions.stop.title,
          }),
        )
        .toBeVisible();
      await expect.poll(() => model.doStreamCalls.length).toBe(1);

      // A text of the model, for example an explanation, is no edit.
      stream.output(
        { type: "stream-start", warnings: [] },
        { type: "text-start", id: "text-1" },
        { type: "text-delta", id: "text-1", delta: "The text is short." },
      );
      await expect
        .poll(() => chat.messages.at(-1)?.parts.at(-1)?.type)
        .toBe("text");
      await expect.element(thinking).toBeVisible();

      // A read of the agent is no edit either: the tool has no mark.
      stream.output({
        type: "tool-input-start",
        id: "call-1",
        toolName: "readDocument",
      });
      await expect
        .poll(() => chat.messages.at(-1)?.parts.at(-1)?.type)
        .toBe("tool-readDocument");
      await expect.element(thinking).toBeVisible();

      // A change: "Editing…" from the start of its input.
      stream.output({
        type: "tool-input-start",
        id: "call-2",
        toolName: "editText",
      });
      await expect
        .element(
          page.getByRole("textbox", { name: aiTexts.ai_menu.status.editing }),
        )
        .toBeVisible();

      // The end of the input: the editor applies the change, and the call
      // gets its output. "Editing…" ends then, also while the model call
      // continues.
      const input = JSON.stringify({
        old: "Second paragraph.",
        new: "Second text.",
        reason: "A shorter text.",
      });
      stream.output(
        { type: "tool-input-delta", id: "call-2", delta: input },
        { type: "tool-input-end", id: "call-2" },
        {
          type: "tool-call",
          toolCallId: "call-2",
          toolName: "editText",
          input,
        },
      );
      await expect
        .poll(() => chat.messages.at(-1)?.parts.at(-1))
        .toMatchObject({ type: "tool-editText", state: "output-available" });
      expect(areasOf(agent.store.state)).toHaveLength(1);
      await expect.element(thinking).toBeVisible();
    });

    it("stops a run with the button Stop: the changes before the stop are in the review", async ({
      setupEditor,
      page,
    }) => {
      const { editor, menu } = await setupMenu(setupEditor, changeThenWait());
      editor.setTextCursorPosition("p2", "end");
      menu.openAIMenuAtSelection();
      await page
        .getByRole("option", {
          name: aiTexts.ai_default_commands.summarize.title,
        })
        .click();
      const stop = page.getByRole("button", {
        name: aiTexts.ai_menu.actions.stop.title,
      });
      await expect.element(stop).toBeVisible();

      await stop.click();

      await expect
        .element(
          page.getByRole("option", {
            name: aiTexts.ai_menu.actions.revert.title,
          }),
        )
        .toBeVisible();
    });

    it("rejects all changes with the item Revert", async ({
      setupEditor,
      selectText,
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
      const revert = page.getByRole("option", {
        name: aiTexts.ai_menu.actions.revert.title,
      });

      await revert.click();

      await expect.element(revert).not.toBeInTheDocument();
      expect(textsOf(editor.document)).toEqual([
        "Title",
        "First paragraph.",
        "Second paragraph.",
      ]);
    });

    it("shows a fixed text after a failed request, and continues the request with Retry", async ({
      setupEditor,
      selectText,
      page,
    }) => {
      const { editor, model, menu, chat } = await setupMenu(setupEditor, [
        brokenAnswer("An internal fault of the provider."),
        ...oneChange(),
      ]);
      editor.focus();
      selectText(editor, "Second paragraph.");
      menu.openAIMenuAtSelection();
      await page
        .getByRole("option", {
          name: aiTexts.ai_default_commands.simplify.title,
        })
        .click();
      const field = page.getByRole("textbox", {
        name: aiTexts.ai_menu.status.error,
      });
      await expect.element(field).toBeVisible();
      expect(document.body.textContent).not.toContain("internal fault");

      await page
        .getByRole("option", { name: aiTexts.ai_menu.actions.retry.title })
        .click();

      await expect
        .element(
          page.getByRole("option", {
            name: aiTexts.ai_menu.actions.accept.title,
          }),
        )
        .toBeVisible();
      // Retry is a new message, and the chat has the first request one time.
      expect(lastRequestTexts(model).at(-1)).toBe(RETRY_PROMPT);
      expect(requestsOf(chat)).toEqual([
        "Make the selected text simpler and shorter. Keep its meaning.",
        RETRY_PROMPT,
      ]);
    });

    it("offers Retry after a failure during a review: the agent keeps its tool call, and the review continues", async ({
      setupEditor,
      selectText,
      page,
    }) => {
      // The agent makes one change, its next model call fails, and the
      // model call of the retry answers.
      const { editor, menu, chat, agent, model } = await setupMenu(
        setupEditor,
        [
          edit("Second paragraph.", "Second text.", "A shorter text."),
          brokenAnswer("An internal fault of the provider."),
          textAnswer("Done."),
        ],
      );
      editor.focus();
      selectText(editor, "Second paragraph.");
      menu.openAIMenuAtSelection();
      await page
        .getByRole("option", {
          name: aiTexts.ai_default_commands.simplify.title,
        })
        .click();
      await expect
        .element(
          page.getByRole("textbox", { name: aiTexts.ai_menu.status.error }),
        )
        .toBeVisible();

      await page
        .getByRole("option", { name: aiTexts.ai_menu.actions.retry.title })
        .click();

      // The failure is gone, and the review has its items.
      await expect
        .element(
          page.getByRole("textbox", {
            name: aiTexts.ai_menu.input_placeholder,
          }),
        )
        .toBeVisible();
      await expect
        .element(
          page.getByRole("option", {
            name: aiTexts.ai_menu.actions.accept.title,
          }),
        )
        .toBeVisible();
      expect(chat.status).toBe("ready");
      expect(requestsOf(chat)).toEqual([
        "Make the selected text simpler and shorter. Keep its meaning.",
        RETRY_PROMPT,
      ]);
      // The agent gets its change with the request of Retry: it does not
      // have to make it again.
      expect(JSON.stringify(model.doStreamCalls.at(-1)?.prompt)).toContain(
        '"toolName":"editText"',
      );
      expect(areasOf(agent.store.state)).toHaveLength(1);
    });

    it("closes the menu with Cancel after a failed request, and does not change the document", async ({
      setupEditor,
      selectText,
      page,
    }) => {
      const { editor, model, menu } = await setupMenu(setupEditor, [
        brokenAnswer("An internal fault of the provider."),
      ]);
      editor.focus();
      selectText(editor, "Second paragraph.");
      menu.openAIMenuAtSelection();
      await page
        .getByRole("option", {
          name: aiTexts.ai_default_commands.simplify.title,
        })
        .click();
      const field = page.getByRole("textbox", {
        name: aiTexts.ai_menu.status.error,
      });
      await expect.element(field).toBeVisible();

      await page
        .getByRole("option", { name: aiTexts.ai_menu.actions.cancel.title })
        .click();

      await expect.element(field).not.toBeInTheDocument();
      expect(menu.store.state.aiMenuState).toBe("closed");
      expect(model.doStreamCalls).toHaveLength(1);
      expect(textsOf(editor.document)).toEqual([
        "Title",
        "First paragraph.",
        "Second paragraph.",
      ]);
    });
  });

  describe("aria", () => {
    it("shows a failed request also during a review: the fixed text in the field, with the items of the review", async ({
      setupEditor,
      selectText,
      page,
    }) => {
      // The agent makes one change, and its next model call fails.
      const { editor, menu } = await setupMenu(setupEditor, [
        edit("Second paragraph.", "Second text.", "A shorter text."),
        brokenAnswer("An internal fault of the provider."),
      ]);
      editor.focus();
      selectText(editor, "Second paragraph.");
      menu.openAIMenuAtSelection();
      await page
        .getByRole("option", {
          name: aiTexts.ai_default_commands.simplify.title,
        })
        .click();

      await expect
        .element(
          page.getByRole("textbox", { name: aiTexts.ai_menu.status.error }),
        )
        .toBeVisible();
      await expect
        .element(
          page.getByRole("option", {
            name: aiTexts.ai_menu.actions.accept.title,
          }),
        )
        .toBeVisible();
      await expect
        .element(
          page.getByRole("option", {
            name: aiTexts.ai_menu.actions.revert.title,
          }),
        )
        .toBeVisible();
    });

    it("shows the text of the app for a failed request: the app gets the error of the chat", async ({
      setupEditor,
      selectText,
      page,
    }) => {
      const errors: Error[] = [];
      function MenuOfApp(props: AIMenuProps<AgentMessage>) {
        return (
          <AIMenu
            {...props}
            errorText={(error) => {
              errors.push(error);
              return "The AI service is busy. Try again in a minute.";
            }}
          />
        );
      }
      const { editor, menu, chat } = await setupMenu(
        setupEditor,
        [brokenAnswer("An internal fault of the provider.")],
        testDocument,
        MenuOfApp,
      );
      editor.focus();
      selectText(editor, "Second paragraph.");
      menu.openAIMenuAtSelection();
      await page
        .getByRole("option", {
          name: aiTexts.ai_default_commands.simplify.title,
        })
        .click();

      await expect
        .element(
          page.getByRole("textbox", {
            name: "The AI service is busy. Try again in a minute.",
          }),
        )
        .toBeVisible();
      expect(errors.at(-1)).toBe(chat.error);
    });

    it("shows the fixed text for a failed request if the function of the app gives no text", async ({
      setupEditor,
      selectText,
      page,
    }) => {
      function MenuOfApp(props: AIMenuProps<AgentMessage>) {
        return <AIMenu {...props} errorText={() => undefined} />;
      }
      const { editor, menu } = await setupMenu(
        setupEditor,
        [brokenAnswer("An internal fault of the provider.")],
        testDocument,
        MenuOfApp,
      );
      editor.focus();
      selectText(editor, "Second paragraph.");
      menu.openAIMenuAtSelection();
      await page
        .getByRole("option", {
          name: aiTexts.ai_default_commands.simplify.title,
        })
        .click();

      await expect
        .element(
          page.getByRole("textbox", { name: aiTexts.ai_menu.status.error }),
        )
        .toBeVisible();
    });

    it("gives the field the status of the agent as its name, and keeps the selected item in aria-activedescendant", async ({
      setupEditor,
      selectText,
      page,
    }) => {
      const { editor, menu } = await setupMenu(setupEditor, changeThenWait());
      editor.focus();
      selectText(editor, "Second paragraph.");
      menu.openAIMenuAtSelection();
      const field = page.getByRole("textbox", {
        name: aiTexts.ai_menu.input_placeholder,
      });
      const first = page.getByRole("option", {
        name: aiTexts.ai_default_commands.improve_writing.title,
      });
      await expect.element(first).toBeVisible();
      await expect
        .element(field)
        .toHaveAttribute("aria-activedescendant", first.element().id);

      await first.click();

      // The model gives no output in its second call.
      await expect
        .element(
          page.getByRole("textbox", { name: aiTexts.ai_menu.status.thinking }),
        )
        .toBeVisible();
    });
  });

  describe("keyboard", () => {
    it("moves the selected item with the arrow keys and picks it with Enter, while the focus stays in the field", async ({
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

      await pressKey("ArrowDown");
      await pressKey("ArrowDown");

      const translate = page.getByRole("option", {
        name: aiTexts.ai_default_commands.translate.title,
      });
      await expect.element(translate).toHaveAttribute("aria-selected", "true");
      await expect.element(field).toHaveFocus();

      await pressKey("Enter");

      await expect
        .element(field)
        .toHaveValue(aiTexts.ai_default_commands.translate.prompt_placeholder);
      await expect.element(field).toHaveFocus();
    });

    it("reaches the button Stop with Tab from the field during a run", async ({
      setupEditor,
      pressKey,
      page,
    }) => {
      const { editor, menu } = await setupMenu(setupEditor, changeThenWait());
      editor.setTextCursorPosition("p2", "end");
      menu.openAIMenuAtSelection();
      await pressKey("Enter");
      const field = page.getByRole("textbox", {
        name: aiTexts.ai_menu.status.thinking,
      });
      await expect.element(field).toHaveFocus();

      await pressKey("Tab");
      await expect
        .element(
          page.getByRole("button", {
            name: aiTexts.ai_menu.actions.stop.title,
          }),
        )
        .toHaveFocus();
      await pressKey("Enter");

      await expect
        .element(
          page.getByRole("option", {
            name: aiTexts.ai_menu.actions.accept.title,
          }),
        )
        .toBeVisible();
    });
  });
});
