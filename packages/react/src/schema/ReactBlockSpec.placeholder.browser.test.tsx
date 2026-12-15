import { BlockNoteSchema, createBlockSpec } from "@blocknote/core";
import "@blocknote/core/style.css";
import { describe, expect } from "vite-plus/test";

import "../editor/styles.css";
import { createReactBlockSpec } from "./ReactBlockSpec.js";

const schema = BlockNoteSchema.create().extend({
  blockSpecs: {
    vanilla: createBlockSpec(
      {
        type: "vanilla",
        propSchema: { isEmpty: { default: false } },
        content: "inline",
      },
      {
        render() {
          const dom = document.createElement("p");
          return { dom, contentDOM: dom };
        },
      },
    )(),
    react: createReactBlockSpec(
      {
        type: "react",
        propSchema: { isEmpty: { default: false } },
        content: "inline",
      },
      { render: ({ contentRef }) => <p ref={contentRef} /> },
    )(),
  },
});

describe("ReactBlockSpec", () => {
  describe("integration", () => {
    it.for(["vanilla", "react"] as const)(
      "tracks emptiness in a nested %s block without treating a hard break as empty",
      async (type, { setupEditor, userEvent }) => {
        const { editor, rootNode, rerender } = await setupEditor({
          skin: "raw",
          props: {
            formattingToolbar: false,
            linkToolbar: false,
            sideMenu: false,
            slashMenu: false,
          },
          schema,
          placeholders: { [type]: "Custom placeholder" },
          initialContent: [
            {
              type: "paragraph",
              content: "Parent",
              // A custom data-is-empty prop must not control the placeholder.
              children: [
                { id: "custom", type, props: { isEmpty: true }, content: [] },
              ],
            },
          ],
        });
        function block() {
          return rootNode.querySelector<HTMLElement>(
            `.bn-block-content[data-content-type="${type}"]`,
          )!;
        }
        function placeholder() {
          return getComputedStyle(block(), "::after").content;
        }
        await expect.poll(placeholder).toBe('"Custom placeholder"');
        block().style.setProperty(
          "--bn-editor-placeholder-color",
          "rgb(100, 110, 120)",
        );
        expect(getComputedStyle(block(), "::after").color).toBe(
          "rgb(100, 110, 120)",
        );

        rerender({ editable: false });
        await expect.poll(placeholder).toBe('"Custom placeholder"');
        rerender({ editable: true });
        await expect.poll(placeholder).toBe('"Custom placeholder"');
        editor.setTextCursorPosition("custom", "end");
        editor.focus();
        await userEvent.keyboard("x");
        await expect.poll(placeholder).toBe("none");
        await userEvent.keyboard("{Backspace}");
        await expect.poll(placeholder).toBe('"Custom placeholder"');
        editor.updateBlock("custom", { content: "\n" });
        expect(editor.getBlock("custom")?.content).toMatchObject([
          { type: "text", text: "\n" },
        ]);
        await expect.poll(placeholder).toBe("none");
      },
    );
  });
});
