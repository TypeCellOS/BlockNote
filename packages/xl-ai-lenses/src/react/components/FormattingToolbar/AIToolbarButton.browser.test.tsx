import { FormattingToolbar } from "@blocknote/react";
import { describe, expect } from "vite-plus/test";

import { testDocument } from "../../../testUtil.js";
import {
  aiEditorOptions,
  aiMenuOf,
  aiTexts,
  viewProps,
} from "../../../testUtilUI.js";
import { AIToolbarButton } from "./AIToolbarButton.js";

describe("AIToolbarButton", () => {
  describe("unit", () => {
    it("hides in a read-only editor", async ({ setupEditor, page }) => {
      const { rerender } = await setupEditor({
        initialContent: testDocument,
        ...aiEditorOptions(),
        props: { ...viewProps, editable: false },
        children: <AIToolbarButton />,
      });
      const button = page.getByRole("button", {
        name: aiTexts.formatting_toolbar.ai.tooltip,
      });
      await expect.element(button).not.toBeInTheDocument();

      rerender({ editable: true });

      await expect.element(button).toBeVisible();
    });
  });

  describe("integration", () => {
    it("opens the AI menu below the last selected block, and hides the formatting toolbar", async ({
      setupEditor,
      selectText,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent: testDocument,
        ...aiEditorOptions(),
        props: viewProps,
        children: <AIToolbarButton />,
      });
      editor.focus();
      selectText(editor, "Second paragraph.");

      await page
        .getByRole("button", { name: aiTexts.formatting_toolbar.ai.tooltip })
        .click();

      expect(aiMenuOf(editor).store.state.aiMenuState).toEqual({
        blockId: "p2",
      });
    });
  });

  describe("axe", () => {
    it("has no automated accessibility violations in the formatting toolbar", async ({
      setupEditor,
      page,
      runAxe,
    }) => {
      await setupEditor({
        initialContent: testDocument,
        ...aiEditorOptions(),
        props: viewProps,
        children: (
          <FormattingToolbar>
            <AIToolbarButton />
          </FormattingToolbar>
        ),
      });

      const { violations } = await runAxe(page.getByRole("toolbar"));

      expect(violations).toEqual([]);
    });
  });

  describe("keyboard", () => {
    it("shows a keyboard focus ring", async ({
      setupEditor,
      selectText,
      captureFocusOutline,
      pressKey,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent: testDocument,
        ...aiEditorOptions(),
        props: viewProps,
        children: <AIToolbarButton />,
      });
      editor.focus();
      selectText(editor, "Second paragraph.");
      const button = page.getByRole("button", {
        name: aiTexts.formatting_toolbar.ai.tooltip,
      });
      const compareFocusOutline = captureFocusOutline(button);

      await pressKey("Tab");

      await expect.element(button).toHaveFocus();
      await compareFocusOutline(button);
    });

    it("opens the AI menu with Enter", async ({
      setupEditor,
      selectText,
      pressKey,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent: testDocument,
        ...aiEditorOptions(),
        props: viewProps,
        children: <AIToolbarButton />,
      });
      editor.focus();
      selectText(editor, "Second paragraph.");
      await pressKey("Tab");
      await expect
        .element(
          page.getByRole("button", {
            name: aiTexts.formatting_toolbar.ai.tooltip,
          }),
        )
        .toHaveFocus();

      await pressKey("Enter");

      expect(aiMenuOf(editor).store.state.aiMenuState).toEqual({
        blockId: "p2",
      });
    });
  });
});
