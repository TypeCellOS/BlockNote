import { describe, expect } from "vite-plus/test";

import { BlockNoteSchema } from "../BlockNoteSchema.js";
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

describe("code block language picker", () => {
  it("keeps the picker tappable when the code scroller forms a stacking context", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: "dom",
      schema,
      initialContent: [{ type: "codeBlock", content: "echo hello" }],
    });
    const pre = editor.domElement!.querySelector("pre")!;
    const select = editor.domElement!.querySelector("select")!;
    // iOS Safari gives the scrollable <pre> its own stacking context.
    pre.style.isolation = "isolate";
    const { left, top, width, height } = select.getBoundingClientRect();
    expect(document.elementFromPoint(left + width / 2, top + height / 2)).toBe(
      select,
    );
  });

  it.for([
    ["sh", "shellscript"],
    ["Shell", "shellscript"],
    ["go", "javascript"],
  ] as const)(
    "mounts a block stored as %s and shows %s",
    async ([language, selectedLanguage], { setupEditor }) => {
      const { editor } = await setupEditor({
        mountType: "dom",
        schema,
        initialContent: [
          { type: "codeBlock", props: { language }, content: "echo hello" },
        ],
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

  it.for(["js", "go"])(
    "renders a pasted %s fence and keeps its original language",
    async (language, { setupEditor }) => {
      const { editor } = await setupEditor({ mountType: "dom", schema });

      editor.pasteMarkdown(`\`\`\`${language}\nconst a = 1;\n\`\`\``);

      expect(editor.domElement?.querySelector("select")?.value).toBe(
        "javascript",
      );
      expect(editor.document).toContainEqual(
        expect.objectContaining({ type: "codeBlock", props: { language } }),
      );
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
      mountType: "dom",
      schema,
      initialContent: [
        {
          type: "codeBlock",
          props: { language: "go" },
          content: "package main",
        },
      ],
    });

    expect(
      editor.domElement?.querySelector("select")?.selectedOptions[0],
    ).toMatchObject({
      text: "Plain Text",
      disabled: true,
    });
  });
});
