import { SuggestionMenu } from "@blocknote/core/extensions";
import { describe, expect } from "vite-plus/test";

import { SuggestionMenuPopover } from "./SuggestionMenuPopover.js";

describe("SuggestionMenuPopover", () => {
  describe("unit", () => {
    it("follows the trigger when a banner moves the editor without scrolling", async ({
      setupEditor,
      page,
    }) => {
      const { editor, rootNode } = await setupEditor({
        skin: "raw",
        props: { slashMenu: false, emojiPicker: false },
        children: (
          <SuggestionMenuPopover triggerCharacter="/">
            {() => <div>Suggestions</div>}
          </SuggestionMenuPopover>
        ),
      });
      rootNode.style.overflow = "auto";
      editor.getExtension(SuggestionMenu)!.openSuggestionMenu("/", {
        deleteTriggerCharacter: true,
      });
      const menu = page.getByText("Suggestions");
      await expect.element(menu).toBeVisible();
      const trigger = rootNode.querySelector(".bn-suggestion-decorator")!;
      const triggerTop = trigger.getBoundingClientRect().top;
      function menuTop() {
        return menu.element().getBoundingClientRect().top;
      }
      await expect.poll(menuTop).toBeGreaterThan(triggerTop);
      const initialTop = menuTop();

      // Move only the editor, leaving the popover's portal in place.
      const banner = document.createElement("div");
      banner.style.height = "60px";
      editor.domElement!.before(banner);

      expect(trigger.getBoundingClientRect().top).toBe(triggerTop + 60);
      await expect.poll(menuTop).toBeCloseTo(initialTop + 60, 0);
      await expect.element(menu).toBeVisible();
    });
  });
});
