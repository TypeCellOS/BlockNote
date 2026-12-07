import { describe, expect, type TestContext } from "vite-plus/test";

import type { SetupEditor } from "../../../../../../tests/src/commands/browser/setupEditor.js";

import { textsOf } from "../../../testUtil.js";
import { textAnswer } from "../../../testUtilChat.js";
import { edit } from "../../../testUtilReview.js";
import {
  aiEditorOptions,
  aiTexts,
  markedTexts,
  setupReviewPanel,
  twoChanges,
  viewProps,
} from "../../../testUtilUI.js";
import {
  yjsAgentChat,
  yjsDocuments,
  yjsEditorOptions,
} from "../../../testUtilYjs.js";
import { ReviewPanel } from "./ReviewPanel.js";

// The review panel in the view of an editor with the document agent. The
// tests run on each of the two displays of the proposal mode (see
// `testUtilDisplay.ts`). One integration test uses the Yjs 14 mode.

const texts = aiTexts.review;
const accept = aiTexts.ai_menu.actions.accept.title;

/** An editor of the Yjs 14 mode with the review panel, and the chat of its agent. */
async function setupYjsReviewPanel(
  {
    setupEditor,
    onTestFinished,
  }: {
    setupEditor: SetupEditor;
    onTestFinished: TestContext["onTestFinished"];
  },
  answers: ReturnType<typeof textAnswer>[],
) {
  const { editor } = await setupEditor({
    ...yjsEditorOptions(onTestFinished, await yjsDocuments()),
    dictionary: aiEditorOptions().dictionary,
    props: viewProps,
    children: <ReviewPanel />,
  });
  return yjsAgentChat(editor, answers);
}

describe("ReviewPanel", () => {
  describe("unit", () => {
    it("shows a card for each area, in the sequence of the document, with the changed words in its header and the reasons of the agent as its comments", async ({
      setupEditor,
      page,
    }) => {
      const { review } = await setupReviewPanel(setupEditor, twoChanges());

      await review();

      const first = page.getByRole("group", { name: texts.change_label(1) });
      const second = page.getByRole("group", { name: texts.change_label(2) });
      await expect.element(first).toMatchTextContent(/^Changed: New title/);
      await expect.element(first).toMatchTextContent(/A clearer title\.$/);
      await expect.element(second).toMatchTextContent(/^Changed: text\./);
      await expect.element(second).toMatchTextContent(/A shorter text\.$/);
    });

    it("shows a fixed text in the card of a change for which the agent gave no reason", async ({
      setupEditor,
      page,
    }) => {
      const { review } = await setupReviewPanel(setupEditor, [
        edit("Second paragraph.", "Second text.", ""),
        textAnswer("Done."),
      ]);

      await review();

      await expect
        .element(page.getByRole("group", { name: texts.change_label(1) }))
        .toMatchTextContent(texts.no_reason);
    });

    it("shows no card and no decision while no review is open", async ({
      setupEditor,
      page,
    }) => {
      await setupReviewPanel(setupEditor, twoChanges());

      const panel = page.getByRole("region", { name: texts.panel_label });
      await expect.element(panel).toBeInTheDocument();
      expect(panel.getByRole("button").elements()).toEqual([]);
    });
  });

  describe("integration", () => {
    it("accepts the area of a card: its change goes into the document, and the card of the other area stays", async ({
      setupEditor,
      page,
    }) => {
      const { editor, agent, review } = await setupReviewPanel(
        setupEditor,
        twoChanges(),
      );
      await review();

      await page
        .getByRole("group", { name: texts.change_label(1) })
        .getByRole("button", { name: accept })
        .click();

      expect(textsOf(agent.mainDocument())).toEqual([
        "New title",
        "First paragraph.",
        "Second paragraph.",
      ]);
      // The other area is the first area now.
      await expect
        .element(page.getByRole("group", { name: texts.change_label(1) }))
        .toMatchTextContent(/A shorter text\./);
      await expect
        .element(page.getByRole("group", { name: texts.change_label(2) }))
        .not.toBeInTheDocument();
      expect(editor.isEditable).toBe(false);
    });

    it("rejects the area of a card: its change goes away, and the document does not change", async ({
      setupEditor,
      page,
    }) => {
      const { agent, review } = await setupReviewPanel(
        setupEditor,
        twoChanges(),
      );
      await review();

      await page
        .getByRole("group", { name: texts.change_label(2) })
        .getByRole("button", { name: texts.reject })
        .click();

      expect(textsOf(agent.mainDocument())).toEqual([
        "Title",
        "First paragraph.",
        "Second paragraph.",
      ]);
      await expect
        .element(page.getByRole("group", { name: texts.change_label(2) }))
        .not.toBeInTheDocument();
    });

    it("accepts all changes, and ends the review", async ({
      setupEditor,
      page,
    }) => {
      const { editor, review } = await setupReviewPanel(
        setupEditor,
        twoChanges(),
      );
      await review();

      await page.getByRole("button", { name: texts.accept_all }).click();

      expect(textsOf(editor.document)).toEqual([
        "New title",
        "First paragraph.",
        "Second text.",
      ]);
      await expect
        .element(page.getByRole("group", { name: texts.change_label(1) }))
        .not.toBeInTheDocument();
      expect(editor.isEditable).toBe(true);
    });

    it("rejects all changes, and ends the review", async ({
      setupEditor,
      page,
    }) => {
      const { editor, review } = await setupReviewPanel(
        setupEditor,
        twoChanges(),
      );
      await review();

      await page.getByRole("button", { name: texts.reject_all }).click();

      expect(textsOf(editor.document)).toEqual([
        "Title",
        "First paragraph.",
        "Second paragraph.",
      ]);
      expect(editor.isEditable).toBe(true);
    });

    it("marks the card and the changes of its area in the editor while the pointer is on the card", async ({
      setupEditor,
      page,
    }) => {
      const { editor, review } = await setupReviewPanel(
        setupEditor,
        twoChanges(),
      );
      await review();
      const group = page.getByRole("group", { name: texts.change_label(2) });
      const card = page.elementLocator(
        group.element().querySelector(".bn-ai-review-card")!,
      );

      await group.hover();

      await expect.poll(() => markedTexts(editor)).toContain("text");
      expect(markedTexts(editor)).not.toContain("New");
      await expect.element(card).toHaveClass(/selected/);

      // The pointer goes to the editor, out of the card.
      await page.elementLocator(editor.domElement!).hover();

      await expect.poll(() => markedTexts(editor)).toBe("");
      await expect.element(card).not.toHaveClass(/selected/);
    });

    it("works with the extension of the Yjs 14 mode: a card for each area, with the changed words in its header and the reasons of the agent", async ({
      setupEditor,
      onTestFinished,
      page,
    }) => {
      const { agent, chat } = await setupYjsReviewPanel(
        { setupEditor, onTestFinished },
        twoChanges(),
      );

      await agent.send(chat, { text: "Change the document." });

      const first = page.getByRole("group", { name: texts.change_label(1) });
      const second = page.getByRole("group", { name: texts.change_label(2) });
      await expect.element(first).toMatchTextContent(/^Changed: New title/);
      await expect.element(first).toMatchTextContent(/A clearer title\.$/);
      await expect.element(second).toMatchTextContent(/^Changed: text\./);
      await expect.element(second).toMatchTextContent(/A shorter text\.$/);
    });
  });

  describe("aria", () => {
    it("names the panel, each card and its decisions, and announces the changes that wait", async ({
      setupEditor,
      page,
    }) => {
      const { review } = await setupReviewPanel(setupEditor, twoChanges());
      await review();

      await expect.element(
        page.getByRole("region", { name: texts.panel_label }),
      ).toMatchAriaInlineSnapshot(`
        - region "Changes of the AI":
          - text: 2 changes of the AI wait for your decision.
          - group "Change 1":
            - paragraph: "Changed: New title"
            - toolbar:
              - button "Accept":
                - img
              - button "Reject":
                - img
            - img "AI"
            - paragraph: AI
            - text: A clearer title.
          - group "Change 2":
            - paragraph: "Changed: text."
            - toolbar:
              - button "Accept":
                - img
              - button "Reject":
                - img
            - img "AI"
            - paragraph: AI
            - text: A shorter text.
          - toolbar:
            - button "Accept all"
            - button "Reject all"
      `);
    });
  });

  describe("axe", () => {
    it("has no violation during the review", async ({
      setupEditor,
      page,
      runAxe,
    }) => {
      const { review } = await setupReviewPanel(setupEditor, twoChanges());
      await review();
      const panel = page.getByRole("region", { name: texts.panel_label });
      await expect
        .element(page.getByRole("group", { name: texts.change_label(2) }))
        .toBeVisible();

      const { violations } = await runAxe(panel);

      expect(violations).toEqual([]);
    });
  });

  describe("keyboard", () => {
    it("decides on each area by keyboard: the focus marks the area, stays in the panel after a decision, and goes to the editor at the end of the review", async ({
      setupEditor,
      pressKey,
      page,
    }) => {
      const { editor, review } = await setupReviewPanel(
        setupEditor,
        twoChanges(),
      );
      await review();
      const first = page.getByRole("group", { name: texts.change_label(1) });
      first.element().querySelector<HTMLElement>(".bn-ai-review-card")!.focus();

      await pressKey("Tab");

      await expect
        .element(first.getByRole("button", { name: accept }))
        .toHaveFocus();
      await expect.poll(() => markedTexts(editor)).toContain("New");

      await pressKey("Enter");

      // The other area is the first area now: its card keeps the focus.
      await expect
        .element(first.getByRole("button", { name: accept }))
        .toHaveFocus();
      await expect.element(first).toMatchTextContent(/A shorter text\./);

      await pressKey("Enter");

      await expect
        .element(page.elementLocator(editor.domElement!))
        .toHaveFocus();
      expect(textsOf(editor.document)).toEqual([
        "New title",
        "First paragraph.",
        "Second text.",
      ]);
    });

    it("shows a focus outline on a card that has the focus by a key", async ({
      setupEditor,
      captureFocusOutline,
      pressKey,
      page,
    }) => {
      const { review } = await setupReviewPanel(setupEditor, twoChanges());
      await review();
      const second = page.elementLocator(
        page
          .getByRole("group", { name: texts.change_label(2) })
          .element()
          .querySelector(".bn-ai-review-card")!,
      );
      const compareFocusOutline = captureFocusOutline(second);
      page
        .getByRole("group", { name: texts.change_label(1) })
        .getByRole("button", { name: texts.reject })
        .element()
        .focus();

      await pressKey("Tab");

      await expect.element(second).toHaveFocus();
      await compareFocusOutline();
    });
  });
});
