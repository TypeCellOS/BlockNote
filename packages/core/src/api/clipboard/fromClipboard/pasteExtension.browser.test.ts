import { describe, expect } from "vite-plus/test";

describe("clipboard paste", () => {
  it("preserves BlockNote formatting when only standard clipboard types survive", async ({
    setupEditor,
    captureEditorClipboard,
    dispatchClipboardEvent,
  }) => {
    const { editor: source } = await setupEditor({
      mountType: "dom",
      initialContent: [
        {
          id: "colored",
          type: "paragraph",
          props: { textAlignment: "center" },
          content: [
            { type: "text", text: "Red", styles: { textColor: "red" } },
            " and ",
            { type: "link", href: "https://example.com", content: "a link" },
          ],
        },
        { id: "last", type: "paragraph", content: "Second paragraph" },
      ],
    });
    source.setSelection("colored", "last");
    const copied = captureEditorClipboard(source);
    const clipboard = new DataTransfer();
    const html = copied.getData("text/html");
    expect(
      html.startsWith('<template data-blocknote-clipboard="true"></template>'),
    ).toBe(true);
    clipboard.setData("text/html", html);
    clipboard.setData("text/plain", copied.getData("text/plain"));
    expect(clipboard.getData("text/plain")).toContain(
      "[a link](https://example.com)",
    );

    const { editor } = await setupEditor({ mountType: "dom" });
    dispatchClipboardEvent(editor.domElement!, "paste", clipboard);

    expect(editor.document[0]).toMatchObject({
      type: "paragraph",
      props: { textAlignment: "center" },
      content: [
        { type: "text", text: "Red", styles: { textColor: "red" } },
        { type: "text", text: " and " },
        { type: "link", href: "https://example.com" },
      ],
    });
  });

  it("recognizes the BlockNote template when labeled as plain text", async ({
    setupEditor,
    dispatchClipboardEvent,
  }) => {
    const { editor } = await setupEditor({ mountType: "dom" });
    const clipboard = new DataTransfer();
    clipboard.setData(
      "text/plain",
      '<template data-blocknote-clipboard="true"></template><p><u>HTML</u></p>',
    );

    dispatchClipboardEvent(editor.domElement!, "paste", clipboard);

    expect(editor.document[0].content).toEqual([
      { type: "text", text: "HTML", styles: { underline: true } },
    ]);
  });

  it.for([
    {
      name: "prefers marked HTML even without other BlockNote attributes",
      html: '<template data-blocknote-clipboard="true"></template><p><u>HTML</u></p>',
      content: [{ type: "text", text: "HTML", styles: { underline: true } }],
    },
    {
      name: "still prefers Markdown for HTML with only legacy attributes",
      html: '<span data-style-type="textColor" data-value="red">HTML</span>',
      content: [{ type: "text", text: "Markdown", styles: { bold: true } }],
    },
    {
      name: "still prefers Markdown for unmarked HTML",
      html: "<p><strong>**Markdown**</strong></p>",
      content: [{ type: "text", text: "Markdown", styles: { bold: true } }],
    },
  ])(
    "$name",
    async ({ html, content }, { setupEditor, dispatchClipboardEvent }) => {
      const { editor } = await setupEditor({ mountType: "dom" });
      const clipboard = new DataTransfer();
      clipboard.setData("text/html", html);
      clipboard.setData("text/plain", "**Markdown**");

      dispatchClipboardEvent(editor.domElement!, "paste", clipboard);

      expect(editor.document[0].content).toEqual(content);
    },
  );
});
