import { describe, expect } from "vite-plus/test";
import "../../editor/Block.css";
import type { BlockNoteEditor } from "../../editor/BlockNoteEditor.js";
import { SideMenuExtension } from "./SideMenu.js";

function blockContent(editor: BlockNoteEditor, id: string) {
  return editor.domElement!.querySelector(
    `[data-id="${id}"] .bn-block-content`,
  )!;
}

function dropNextTo(
  editor: BlockNoteEditor,
  source: string,
  target: string,
  side: "before" | "after",
) {
  const content = blockContent(editor, target);
  const rect = content.getBoundingClientRect();
  dropBlock(editor, source, content, {
    x: side === "before" ? rect.left + 1 : rect.right - 1,
    y: (rect.top + rect.bottom) / 2,
  });
}

function dropBlock(
  editor: BlockNoteEditor,
  source: string,
  target: Element,
  { x, y }: { x: number; y: number },
) {
  const sideMenu = editor.getExtension(SideMenuExtension)!;
  const dataTransfer = new DataTransfer();
  sideMenu.blockDragStart({ dataTransfer, clientY: y }, source);
  const options = {
    bubbles: true,
    cancelable: true,
    dataTransfer,
    clientX: x,
    clientY: y,
  };
  try {
    // The handle dispatches dragstart outside the editable surface. The
    // editor reads the BlockNote payload when that event reaches its root.
    editor.domElement!.parentElement!.dispatchEvent(
      new DragEvent("dragstart", options),
    );
    target.dispatchEvent(new DragEvent("dragover", options));
    target.dispatchEvent(new DragEvent("drop", options));
    target.dispatchEvent(new DragEvent("dragend", options));
  } finally {
    sideMenu.blockDragEnd();
  }
}

describe("dropping blocks", () => {
  it("moves a block into and back out of a nested group", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: "dom",
      initialContent: [
        { id: "moving", type: "paragraph", content: "Moving" },
        {
          id: "parent",
          type: "paragraph",
          content: "Parent",
          children: [{ id: "child", type: "paragraph", content: "Child" }],
        },
        { id: "last", type: "paragraph", content: "Last" },
      ],
    });
    const [moving, parent, last] = editor.document;

    dropNextTo(editor, "moving", "child", "before");
    expect(editor.document).toEqual([
      { ...parent, children: [moving, ...parent.children] },
      last,
    ]);

    dropNextTo(editor, "moving", "last", "before");
    expect(editor.document).toEqual([parent, moving, last]);
  });

  it("keeps the dropped block in view when the previous caret is scrolled out", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const scroller = document.createElement("div");
    scroller.style.height = "180px";
    scroller.style.overflowY = "auto";
    document.body.append(scroller);
    onTestFinished(() => scroller.remove());
    const { editor } = await setupEditor({
      mountType: false,
      initialContent: Array.from({ length: 20 }, (_, index) => ({
        id: `p${index}`,
        type: "paragraph" as const,
        content: `Paragraph ${index}`,
      })),
    });
    editor.mount(scroller);
    editor.setTextCursorPosition("p0");
    editor.focus();
    scroller.scrollTop +=
      blockContent(editor, "p15").getBoundingClientRect().top -
      scroller.getBoundingClientRect().top -
      20;

    expect(
      blockContent(editor, "p0").getBoundingClientRect().bottom,
    ).toBeLessThan(scroller.getBoundingClientRect().top);
    dropNextTo(editor, "p15", "p17", "after");

    expect(editor.document.slice(15, 18).map(({ id }) => id)).toEqual([
      "p16",
      "p17",
      "p15",
    ]);
    await expect
      .poll(() => {
        const viewport = scroller.getBoundingClientRect();
        const moved = blockContent(editor, "p15").getBoundingClientRect();
        return moved.top >= viewport.top && moved.bottom <= viewport.bottom;
      })
      .toBe(true);
  });

  it.for(["content", "gutter"] as const)(
    "types into the moved block after dropping in the %s",
    async (area, { setupEditor, userEvent }) => {
      const { editor } = await setupEditor({
        mountType: "dom",
        initialContent: [
          { id: "a", type: "paragraph", content: "Block A" },
          { id: "b", type: "paragraph", content: "Block B" },
        ],
      });
      const target = blockContent(editor, "b");
      const rect = target.getBoundingClientRect();
      dropBlock(editor, "a", area === "gutter" ? editor.domElement! : target, {
        x: area === "gutter" ? rect.left - 7 : rect.right - 1,
        y: rect.bottom - 2,
      });

      expect(editor.document.map((block) => block.id)).toEqual(["b", "a"]);
      await expect.poll(() => document.activeElement).toBe(editor.domElement);
      await userEvent.keyboard("!");
      expect(blockContent(editor, "b").textContent).toBe("Block B");
      expect(blockContent(editor, "a").textContent).toBe("Block A!");
    },
  );

  it.for(["paragraph", "image", "selection", "toggle"] as const)(
    "restores the dragged %s and its visible selection on keyboard undo",
    async (kind, { setupEditor, MOD, userEvent }) => {
      const initialContent =
        kind === "selection"
          ? [
              { id: "a", type: "paragraph", content: "A" } as const,
              { id: "b", type: "paragraph", content: "B" } as const,
              { id: "target", type: "paragraph", content: "Target" } as const,
            ]
          : [
              kind === "image"
                ? ({ id: "a", type: "image" } as const)
                : ({ id: "a", type: "paragraph", content: "A" } as const),
              {
                id: "target",
                type: kind === "toggle" ? "toggleListItem" : "paragraph",
                content: "Target",
              } as const,
            ];
      const { editor } = await setupEditor({
        mountType: "dom",
        initialContent,
      });
      const originalDocument = editor.document;
      if (kind === "selection") {
        editor.setSelection("a", "b");
      }
      const target = blockContent(editor, "target");
      const rect = target.getBoundingClientRect();
      dropBlock(editor, "a", target, {
        x: kind === "toggle" ? (rect.left + rect.right) / 2 : rect.right - 1,
        y: (rect.top + rect.bottom) / 2,
      });
      if (kind === "toggle") {
        expect(editor.document[0].children.map(({ id }) => id)).toEqual(["a"]);
      } else {
        expect(editor.document.map(({ id }) => id)).toEqual(
          kind === "selection" ? ["target", "a", "b"] : ["target", "a"],
        );
      }

      await expect.poll(() => document.activeElement).toBe(editor.domElement);
      await userEvent.keyboard(`{${MOD}>}z{/${MOD}}`);
      expect(editor.document).toEqual(originalDocument);
      expect(editor.getSelectionCutBlocks()).toMatchObject({
        blocks:
          kind === "selection" ? [{ id: "a" }, { id: "b" }] : [{ id: "a" }],
        blockCutAtStart: undefined,
        blockCutAtEnd: undefined,
      });
      const nativeSelection = document.getSelection()!;
      expect(nativeSelection.isCollapsed).toBe(false);
      expect(
        nativeSelection.getRangeAt(0).intersectsNode(blockContent(editor, "a")),
      ).toBe(true);
      expect(
        editor.domElement!.classList.contains("ProseMirror-hideselection"),
      ).toBe(false);
    },
  );
});
