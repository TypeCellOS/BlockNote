import { describe, expect } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { SuggestionMenu } from "../../extensions/SuggestionMenu/SuggestionMenu.js";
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

it.for([
  ["Intro", "Intro"],
  ["标题", "标题"],
  ["{Enter}Intro", "Intro"],
  ["{Shift>}{Enter}{/Shift}Intro", "Intro"],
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

    expect(editor.document).toEqual([
      expect.objectContaining({
        type: "paragraph",
        content: [{ type: "text", text, styles: {} }],
      }),
      ...before,
    ]);
  },
);

it("opens the slash menu before leading code without a keypress", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    initialContent: [{ id: "code", type: "codeBlock", content: "let x = 1;" }],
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
      type: "paragraph",
      content: [{ type: "text", text: "/", styles: {} }],
    }),
    ...before,
  ]);
  expect(editor.undo()).toBe(true);
  expect(editor.document).toEqual(before);
});
