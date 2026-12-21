import "@blocknote/core/style.css";

import { BlockNoteSchema, createExtension } from "@blocknote/core";
import { SourceInlineContentWithPreviewExtension } from "@blocknote/core/extensions";
import { Plugin, TextSelection } from "prosemirror-state";
import { flushSync } from "react-dom";
import { describe, expect, vi } from "vite-plus/test";

import type { SetupEditor } from "../../../../tests/src/commands/browser/setupEditor.js";
import { createReactInlineMathSpec } from "./createReactMathInlineContentSpec.js";

const schema = BlockNoteSchema.create().extend({
  inlineContentSpecs: { math: createReactInlineMathSpec() },
});

function canClickCenter(control: Element) {
  const root = control.getRootNode();
  const target = root instanceof ShadowRoot ? root : control.ownerDocument;
  const { x, y, width, height } = control.getBoundingClientRect();
  return control.contains(
    target.elementFromPoint(x + width / 2, y + height / 2),
  );
}

describe("MathInlinePreviewWithPopup", () => {
  function scrollingTable(content: string) {
    return {
      type: "table" as const,
      content: {
        type: "tableContent" as const,
        rows: [
          {
            cells: [
              "A",
              [{ type: "math" as const, content }],
              "C",
              "D",
              "E",
              "F",
            ],
          },
        ],
      },
    };
  }

  describe("integration", () => {
    it.for(["document", "shadow"] as const)(
      "edits a clipped table cell's equation and returns the caret after it on OK (%s)",
      async (mode, { setupEditor, userEvent }) => {
        const { editor, rootNode } = await setupEditor({
          skin: "raw",
          shadowDOM: mode === "shadow",
          // Even if floating UI leaves the shadow root, editable content must stay.
          props: { portalElements: { default: document.body } },
          schema,
          trailingBlock: false,
          // A transformed scroll container also clips fixed-position descendants.
          outside: ({ children }) => (
            <div style={{ overflow: "hidden", transform: "translateZ(0)" }}>
              {children}
            </div>
          ),
          initialContent: [
            {
              type: "table",
              content: {
                type: "tableContent",
                rows: [{ cells: [[{ type: "math", content: "x^2" }]] }],
              },
            },
          ],
        });
        await userEvent.click(
          rootNode.querySelector<HTMLElement>(".bn-preview-container")!,
        );
        const popup = rootNode.querySelector<HTMLElement>(
          ".bn-source-block-popup",
        )!;
        const ok = popup.querySelector("button")!;
        expect(popup.getRootNode() instanceof ShadowRoot).toBe(
          mode === "shadow",
        );
        await vi.waitFor(() => {
          expect(canClickCenter(popup.querySelector("pre")!)).toBe(true);
          expect(canClickCenter(ok)).toBe(true);
        });
        await userEvent.keyboard("+1");
        await userEvent.click(ok);
        await expect.poll(() => editor.isFocused()).toBe(true);
        // Blur alone can dismiss the popup. Type again to check the caret moved
        // out of the source and into the same cell, immediately after the equation.
        await userEvent.keyboard("!");
        await expect
          .poll(() => editor.document[0].content)
          .toMatchObject({
            rows: [
              {
                cells: [
                  {
                    content: [
                      { type: "math", content: "x^2+1" },
                      { type: "text", text: "!" },
                    ],
                  },
                ],
              },
            ],
          });
      },
    );

    it("tracks the equation as its table scrolls out of view and back", async ({
      setupEditor,
      userEvent,
      dispatchClipboardEvent,
      selectText,
    }) => {
      const { editor, rootNode } = await setupEditor({
        skin: "raw",
        schema,
        outside: ({ children }) => <div style={{ width: 440 }}>{children}</div>,
        initialContent: [scrollingTable("x")],
      });
      const table = rootNode.querySelector<HTMLElement>(".tableWrapper")!;
      const preview = table.querySelector<HTMLElement>(
        ".bn-preview-container",
      )!;
      const popup = table.querySelector<HTMLElement>(".bn-source-block-popup")!;
      const ok = popup.querySelector("button")!;
      const width = table.scrollWidth;
      await userEvent.click(preview);

      async function expectAligned() {
        await vi.waitFor(() => {
          expect(canClickCenter(ok)).toBe(true);
          expect(
            Math.abs(
              popup.getBoundingClientRect().left -
                preview.getBoundingClientRect().left,
            ),
          ).toBeLessThan(1);
        });
      }
      async function scrollEquationOutOfView() {
        table.scrollLeft = width;
        await expect.poll(() => canClickCenter(ok)).toBe(false);
      }
      await expectAligned();
      expect(table.scrollWidth).toBe(width);
      table.scrollLeft = 60;
      await expectAligned();
      await scrollEquationOutOfView();
      table.scrollLeft = 0;
      await expectAligned();
      await scrollEquationOutOfView();
      await userEvent.keyboard("y");
      await expectAligned();

      const clipboard = new DataTransfer();
      clipboard.setData("text/plain", "z");
      await scrollEquationOutOfView();
      dispatchClipboardEvent(editor.domElement!, "paste", clipboard);
      await expect
        .poll(() => popup.querySelector("code")?.textContent)
        .toBe("xyz");
      await expectAligned();

      selectText(editor, "z");
      expect(editor.getSelectedText()).toBe("z");
      await scrollEquationOutOfView();
      dispatchClipboardEvent(editor.domElement!, "cut", new DataTransfer());
      await expectAligned();
      await userEvent.keyboard("{Enter}");
      await expect.poll(() => popup.offsetHeight).toBe(0);
      expect(popup.querySelector("code")?.textContent).toBe("xy");
    });
  });

  describe("keyboard", () => {
    it("reveals an offscreen equation when moving the caret inside it", async ({
      setupEditor,
      userEvent,
    }) => {
      const { editor, rootNode } = await setupEditor({
        schema,
        skin: "raw",
        outside: ({ children }) => <div style={{ width: 440 }}>{children}</div>,
        initialContent: [scrollingTable("xy")],
      });
      const table = rootNode.querySelector<HTMLElement>(".tableWrapper")!;
      await userEvent.click(
        table.querySelector<HTMLElement>(".bn-preview-container")!,
      );
      const source = table.querySelector(".bn-source-block-popup pre")!;
      await expect
        .poll(() => editor.isFocused() && canClickCenter(source))
        .toBe(true);
      table.scrollLeft = table.scrollWidth;
      await expect.poll(() => canClickCenter(source)).toBe(false);
      await userEvent.keyboard("{ArrowLeft}");
      await expect.poll(() => canClickCenter(source)).toBe(true);
      await userEvent.keyboard("+");
      await expect.poll(() => source.textContent).toBe("x+y");
    });
  });
});

it.for([
  { editable: false, batched: false, pluginReadOnly: false },
  { editable: true, batched: false, pluginReadOnly: false },
  { editable: true, batched: true, pluginReadOnly: false },
  { editable: true, batched: false, pluginReadOnly: true },
  { editable: true, batched: true, pluginReadOnly: true },
])(
  "inline math popup follows editability (#3291): %j",
  async (
    { editable, batched, pluginReadOnly },
    { setupEditor, selectText },
  ) => {
    const pluginEditability = createExtension(() => ({
      key: "testPluginEditability",
      prosemirrorPlugins: [
        new Plugin({ props: { editable: () => !pluginReadOnly } }),
      ],
    }));
    const { editor, rootNode: host } = await setupEditor({
      skin: "raw",
      props: { editable },
      schema,
      extensions: [pluginEditability()],
      trailingBlock: false,
      initialContent: [
        {
          type: "paragraph",
          content: [{ type: "math", content: "x^2" }],
        },
      ],
    });

    async function expectPopup(open: boolean) {
      expect(editor.getSelectedText()).toBe("x^2");
      const selected = editor.getExtension(
        SourceInlineContentWithPreviewExtension,
      )!.store.state.selected;
      expect(selected !== undefined).toBe(open);
      await vi.waitFor(() =>
        expect(
          host
            .querySelector(".bn-preview-with-source-popup")
            ?.getAttribute("data-open"),
        ).toBe(String(open)),
      );
    }

    // Read-only ProseMirror views still move the selection on click. Exercise
    // that selection path directly, independently of the guarded preview click.
    flushSync(() => {
      selectText(editor, "x^2");
    });

    await expectPopup(editable && !pluginReadOnly);

    if (editable) {
      flushSync(() => {
        if (batched) {
          editor.transact(() => {
            editor.isEditable = false;
          });
        } else {
          editor.isEditable = false;
        }
      });

      await expectPopup(false);

      flushSync(() => {
        if (batched) {
          editor.transact(() => {
            editor.isEditable = true;
          });
        } else {
          editor.isEditable = true;
        }
      });

      await expectPopup(!pluginReadOnly);
    }
  },
);

it("tracks inline source popups through the editor API", async ({
  setupEditor,
  selectText,
}) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    schema,
    initialContent: [
      { type: "paragraph", content: [{ type: "math", content: "x^2" }] },
    ],
  });
  expect(editor.domElement?.isConnected).toBe(true);
  selectText(editor, "x^2").collapseToStart();
  const { store } = editor.getExtension(
    SourceInlineContentWithPreviewExtension,
  )!;
  const selected = store.state.selected;
  expect(selected).toBeDefined();
  editor.isEditable = false;
  expect(store.state.selected).toBeUndefined();
  editor.isEditable = true;
  expect(store.state.selected).toBe(selected);
});

describe("copying an equation (#3503)", () => {
  const content = ["ab ", { type: "math" as const, content: "x^2" }, " cd"];
  // "ab " spans 3-6, the equation 6-11 (its source 7-10), and " cd" 11-14.

  async function setup(setupEditor: SetupEditor) {
    return setupEditor({
      skin: "raw",
      schema,
      trailingBlock: false,
      initialContent: [{ type: "paragraph", content }],
    });
  }

  function select(
    editor: typeof schema.BlockNoteEditor,
    anchor: number,
    head: number,
  ) {
    editor.transact((tr) =>
      tr.setSelection(TextSelection.create(tr.doc, anchor, head)),
    );
  }

  it("copies the whole equation after clicking it", async ({
    setupEditor,
    userEvent,
    dispatchClipboardEvent,
  }) => {
    const { editor, rootNode } = await setup(setupEditor);
    await userEvent.click(
      rootNode.querySelector<HTMLElement>(".bn-preview-container")!,
    );
    await expect.poll(() => editor.isFocused()).toBe(true);
    // Clicking leaves a collapsed selection in the equation's source.
    expect(editor.prosemirrorState.selection.empty).toBe(true);

    const clipboard = new DataTransfer();
    expect(
      dispatchClipboardEvent(editor.domElement!, "copy", clipboard)
        .defaultPrevented,
    ).toBe(true);
    expect(clipboard.getData("text/plain")).toContain("x^2");

    editor.setTextCursorPosition(editor.document[0], "end");
    dispatchClipboardEvent(editor.domElement!, "paste", clipboard);
    expect(editor.document[0].content).toEqual([
      { type: "text", text: "ab ", styles: {} },
      { type: "math", props: {}, content: "x^2" },
      { type: "text", text: " cd", styles: {} },
      { type: "math", props: {}, content: "x^2" },
    ]);
  });

  it("cuts the whole equation after clicking it", async ({
    setupEditor,
    userEvent,
    dispatchClipboardEvent,
  }) => {
    const { editor, rootNode } = await setup(setupEditor);
    await userEvent.click(
      rootNode.querySelector<HTMLElement>(".bn-preview-container")!,
    );
    await expect.poll(() => editor.isFocused()).toBe(true);

    dispatchClipboardEvent(editor.domElement!, "cut", new DataTransfer());
    expect(editor.document[0].content).toEqual([
      { type: "text", text: "ab  cd", styles: {} },
    ]);
  });

  it.for([
    { anchor: 7, head: 14, pasted: [{ type: "math" }, " cd"] },
    { anchor: 10, head: 14, pasted: [{ type: "math" }, " cd"] },
    { anchor: 3, head: 9, pasted: ["ab ", { type: "math" }] },
  ])(
    "copies the whole equation when only one end ($anchor-$head) is in its source",
    async (
      { anchor, head, pasted },
      { setupEditor, dispatchClipboardEvent },
    ) => {
      const { editor } = await setup(setupEditor);
      select(editor, anchor, head);

      const clipboard = new DataTransfer();
      dispatchClipboardEvent(editor.domElement!, "copy", clipboard);
      editor.replaceBlocks(editor.document, [{ type: "paragraph" }]);
      editor.setTextCursorPosition(editor.document[0], "end");
      dispatchClipboardEvent(editor.domElement!, "paste", clipboard);

      expect(editor.document[0].content).toEqual(
        pasted.map((item) =>
          typeof item === "string"
            ? { type: "text", text: item, styles: {} }
            : { type: "math", props: {}, content: "x^2" },
        ),
      );
    },
  );

  it("copies only the selected text within the source", async ({
    setupEditor,
    dispatchClipboardEvent,
  }) => {
    const { editor } = await setup(setupEditor);
    select(editor, 7, 9);

    const clipboard = new DataTransfer();
    dispatchClipboardEvent(editor.domElement!, "copy", clipboard);
    expect(clipboard.getData("text/plain")).toBe("x^\n");
  });
});
