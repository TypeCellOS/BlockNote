import {
  BlockNoteEditor,
  BlockNoteSchema,
  createBlockSpec,
} from "@blocknote/core";
import "@blocknote/core/style.css";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { BlockNoteViewRaw } from "../editor/BlockNoteView.js";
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

it.each(["vanilla", "react"] as const)(
  "tracks emptiness in a nested %s block without treating a hard break as empty",
  async (type) => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const editor = BlockNoteEditor.create({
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
      return host.querySelector<HTMLElement>(
        `.bn-block-content[data-content-type="${type}"]`,
      )!;
    }
    function placeholder() {
      return getComputedStyle(block(), "::after").content;
    }
    try {
      flushSync(() => root.render(<BlockNoteViewRaw editor={editor} />));
      await expect.poll(placeholder).toBe('"Custom placeholder"');
      block().style.setProperty(
        "--bn-editor-placeholder-color",
        "rgb(100, 110, 120)",
      );
      expect(getComputedStyle(block(), "::after").color).toBe(
        "rgb(100, 110, 120)",
      );

      editor.isEditable = false;
      expect(placeholder()).toBe('"Custom placeholder"');
      editor.isEditable = true;
      editor.setTextCursorPosition("custom", "end");
      editor.focus();
      await userEvent.keyboard("x");
      await expect.poll(placeholder).toBe("none");
      await userEvent.keyboard("{Backspace}");
      await expect.poll(placeholder).toBe('"Custom placeholder"');
      editor.updateBlock("custom", { content: "\n" });
      await expect
        .poll(() => editor.prosemirrorState.selection.$from.parent.content.size)
        .toBe(1);
      await expect.poll(placeholder).toBe("none");
    } finally {
      flushSync(() => root.unmount());
      editor.unmount();
      host.remove();
    }
  },
);
