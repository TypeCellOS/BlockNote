import { expect } from "vite-plus/test";

it.for([
  ['<span style="background-color: red">b</span>', { backgroundColor: "red" }],
  // What Tiptap's Highlight extension writes.
  [
    '<mark style="background-color: red; color: inherit">b</mark>',
    { backgroundColor: "red" },
  ],
  ["<mark>b</mark>", { backgroundColor: "yellow" }],
] as const)(
  "parses the highlight in %s",
  async ([html, styles], { setupEditor }) => {
    const { editor } = await setupEditor({ mountType: "dom" });

    const [block] = editor.tryParseHTMLToBlocks(`<p>a ${html}</p>`);

    expect(block.content).toEqual([
      { type: "text", text: "a ", styles: {} },
      { type: "text", text: "b", styles },
    ]);
  },
);
