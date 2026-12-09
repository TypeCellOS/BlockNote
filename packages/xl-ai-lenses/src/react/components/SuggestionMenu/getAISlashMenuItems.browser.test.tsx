import { en } from "@blocknote/core/locales";
import { describe, expect } from "vite-plus/test";

import { testDocument } from "../../../testUtil.js";
import { aiEditorOptions, aiMenuOf, aiTexts } from "../../../testUtilUI.js";
import { locales } from "../../i18n/index.js";
import { getAISlashMenuItems } from "./getAISlashMenuItems.js";

describe("getAISlashMenuItems", () => {
  it("gives the item that opens the AI menu at the block of the cursor", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: false,
      initialContent: testDocument,
      ...aiEditorOptions(),
    });
    editor.setTextCursorPosition("p1", "end");
    const [item] = getAISlashMenuItems(editor);
    expect(item.title).toBe(aiTexts.slash_menu.ai.title);

    item.onItemClick();

    expect(aiMenuOf(editor).store.state.aiMenuState).toEqual({
      blockId: "p1",
    });
  });

  it("opens the menu at the block before an empty block of the cursor", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: false,
      initialContent: [...testDocument, { id: "empty", type: "paragraph" }],
      ...aiEditorOptions(),
    });
    editor.setTextCursorPosition("empty", "end");

    getAISlashMenuItems(editor)[0].onItemClick();

    expect(aiMenuOf(editor).store.state.aiMenuState).toEqual({
      blockId: "p2",
    });
  });

  it("throws for an editor without the AI menu extension: a fault of the setup of the app", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: false,
      initialContent: testDocument,
      dictionary: { ...en, ai: locales.en },
    });

    expect(() => getAISlashMenuItems(editor)).toThrow(
      "The editor has no AIMenuExtension",
    );
  });
});
