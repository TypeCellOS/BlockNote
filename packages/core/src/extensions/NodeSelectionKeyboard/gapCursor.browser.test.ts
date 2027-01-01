import { expect } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";
import { BlockNoteSchema } from "../../blocks/BlockNoteSchema.js";
import { createBlockSpec } from "../../schema/blocks/createSpec.js";
import { SuggestionMenu } from "../SuggestionMenu/SuggestionMenu.js";

const preview = createBlockSpec(
  { type: "preview", propSchema: {}, content: "plain" },
  {
    meta: { hasPreview: true, isolating: false },
    render() {
      const dom = document.createElement("div");
      const contentDOM = dom.appendChild(document.createElement("span"));
      contentDOM.hidden = true;
      return { dom, contentDOM };
    },
  },
);
const schema = BlockNoteSchema.create().extend({
  blockSpecs: { preview: preview() },
});

it("moves a single image down by inserting a paragraph above it (#2514)", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    initialContent: [{ id: "image", type: "image" }],
  });
  const [image] = editor.document;
  editor.setTextCursorPosition("image");
  editor.focus();
  await userEvent.keyboard("{ArrowUp}{Enter}");
  expect(editor.document).toEqual([
    expect.objectContaining({ type: "paragraph", content: [] }),
    image,
  ]);
});

it.for(["codeBlock", "preview", "image"] as const)(
  "moves directly from a %s to an adjacent paragraph",
  async (type, { setupEditor }) => {
    const { editor } = await setupEditor({
      mountType: "dom",
      schema,
      initialContent: [
        type === "image"
          ? { id: "first", type }
          : { id: "first", type, content: "abc" },
        { id: "text", type: "paragraph", content: "next" },
      ],
    });
    const [first] = editor.document;
    editor.setTextCursorPosition("first", "end");
    editor.focus();
    await userEvent.keyboard("{ArrowRight}x");
    expect(editor.document).toMatchObject([
      first,
      { id: "text", content: [{ text: "xnext" }] },
    ]);
  },
);

it("opens the slash menu in a fresh paragraph before code", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    initialContent: [{ id: "code", type: "codeBlock", content: "abc" }],
  });
  const menu = editor.getExtension(SuggestionMenu)!;
  menu.addSuggestionMenu({ triggerCharacter: "/" });
  const [code] = editor.document;
  editor.setTextCursorPosition("code", "start");
  editor.focus();
  await userEvent.keyboard("{ArrowLeft}/");
  expect(editor.document).toMatchObject([
    { type: "paragraph", content: [{ text: "/" }] },
    code,
  ]);
  await expect
    .poll(() => menu.store.state)
    .toMatchObject({ show: true, triggerCharacter: "/" });
});

it.for([
  ["preview", "preview"],
  ["image", "preview"],
  ["preview", "image"],
  ["codeBlock", "preview"],
  ["image", "image"],
  ["codeBlock", "codeBlock"],
] as const)(
  "inserts between %s and %s from either side",
  async ([left, right], { setupEditor, pressKey }) => {
    for (const forward of [true, false]) {
      const { editor } = await setupEditor({
        mountType: "dom",
        schema,
        initialContent: [
          left === "image"
            ? { id: "left", type: left }
            : { id: "left", type: left, content: "one" },
          right === "image"
            ? { id: "right", type: right }
            : { id: "right", type: right, content: "two" },
        ],
      });
      const [first, last] = editor.document;
      editor.setTextCursorPosition(
        forward ? "left" : "right",
        forward ? "end" : "start",
      );
      editor.focus();
      await pressKey(forward ? "ArrowRight" : "ArrowLeft");
      expect(editor.document).toEqual([first, last]);
      await pressKey("Enter");
      expect(editor.document).toEqual([
        first,
        expect.objectContaining({ type: "paragraph", content: [] }),
        last,
      ]);
      expect(editor.getTextCursorPosition().block.id).toBe(
        editor.document[1].id,
      );
    }
  },
);

it.for(["codeBlock", "preview", "image"] as const)(
  "types at either edge of a %s and undoes in one step",
  async (type, { setupEditor, pressKey }) => {
    for (const leading of [true, false]) {
      const { editor } = await setupEditor({
        mountType: "dom",
        schema,
        initialContent: [
          type === "image"
            ? { id: "original", type }
            : { id: "original", type, content: "one\ntwo" },
        ],
      });
      const before = editor.document;
      editor.setTextCursorPosition("original", leading ? "start" : "end");
      editor.focus();
      await pressKey(leading ? "ArrowLeft" : "ArrowRight");
      await userEvent.keyboard("abc");
      const [paragraph, ...rest] = leading
        ? editor.document
        : editor.document.toReversed();
      expect(rest).toEqual(before);
      expect(paragraph.id).not.toBe("original");
      expect(paragraph).toMatchObject({
        type: "paragraph",
        content: [{ text: "abc" }],
      });
      editor.undo();
      expect(editor.document).toEqual(before);
    }
  },
);

it.for(["start", "end"] as const)(
  "returns to the %s of code without editing",
  async (edge, { setupEditor, pressKey }) => {
    const { editor } = await setupEditor({
      mountType: "dom",
      initialContent: [{ id: "code", type: "codeBlock", content: "abc" }],
    });
    editor.setTextCursorPosition("code", edge);
    editor.focus();
    const outward = edge === "start" ? "ArrowLeft" : "ArrowRight";
    await pressKey(outward);
    await pressKey(outward);
    await pressKey(edge === "start" ? "ArrowRight" : "ArrowLeft");
    await userEvent.keyboard("x");
    expect(editor.document).toMatchObject([
      {
        type: "codeBlock",
        content: [{ text: edge === "start" ? "xabc" : "abcx" }],
      },
    ]);
  },
);
