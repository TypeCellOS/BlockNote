import { BlockNoteSchema, createBlockSpec, isDOMNode } from "@blocknote/core";
import { createReactBlockSpec } from "@blocknote/react";
import { describe, expect } from "vite-plus/test";

describe("Native block drops", () => {
  it("drops an embedded PDF back in place without losing or duplicating it", async ({
    setupEditor,
    blockDrag,
  }) => {
    const pdfUrl = "about:blank";
    const pdf = createReactBlockSpec(
      { type: "pdf", propSchema: { url: { default: "" } }, content: "none" },
      {
        render: ({ block }) => (
          <embed
            type="application/pdf"
            src={block.props.url}
            contentEditable={false}
            draggable={false}
          />
        ),
      },
    );
    const { editor } = await setupEditor({
      schema: BlockNoteSchema.create().extend({ blockSpecs: { pdf: pdf() } }),
      initialContent: [
        { id: "before", type: "paragraph", content: "Before the PDF" },
        { id: "pdf", type: "pdf", props: { url: pdfUrl } },
        { id: "after", type: "paragraph", content: "After the PDF" },
      ],
    });
    const originalDocument = editor.document;
    const editable = editor.domElement!;
    const firstParagraph = editable.querySelector(
      '[data-id="before"] .bn-block-content',
    )!;
    const pdfBlock = editable.querySelector('[data-content-type="pdf"]')!;
    editor.setTextCursorPosition("before");
    editor.focus();

    let dropped = false;
    function recordDrop(event: DragEvent) {
      dropped ||=
        event.isTrusted &&
        isDOMNode(event.target) &&
        firstParagraph.contains(event.target);
    }
    editable.addEventListener("drop", recordDrop, true);
    try {
      await blockDrag.move(pdfBlock, firstParagraph, false);
    } finally {
      editable.removeEventListener("drop", recordDrop, true);
    }

    expect(dropped).toBe(true);
    expect(editor.document).toEqual(originalDocument);
    expect(
      editable
        .querySelector('embed[type="application/pdf"]')
        ?.getAttribute("src"),
    ).toBe(pdfUrl);
  });

  it("drops onto a closed toggle after its target becomes highlighted", async ({
    setupEditor,
    blockDrag,
    positionalMouse,
  }) => {
    const { editor } = await setupEditor({
      initialContent: [
        { id: "toggle", type: "toggleListItem", content: "Toggle" },
        { id: "dragged", type: "paragraph", content: "Dragged" },
      ],
    });
    const dragged = editor.domElement!.querySelector('[data-id="dragged"]')!;
    const target = editor.domElement!.querySelector(
      '[data-id="toggle"] .bn-block-content',
    )!;
    await blockDrag.start(dragged);
    const rect = target.getBoundingClientRect();
    await positionalMouse({
      type: "move",
      x: rect.x + rect.width / 2,
      y: rect.y + rect.height / 2,
      steps: 5,
    });
    // A highlight that replaces the hovered DOM node can cancel a native drop.
    await expect
      .poll(() => target.closest('[data-drop-target="true"]'))
      .not.toBeNull();
    await positionalMouse({ type: "up" });

    await expect
      .poll(() => editor.document.map(({ id }) => id))
      .toEqual(["toggle"]);
    expect(editor.document[0].children.map(({ id }) => id)).toEqual([
      "dragged",
    ]);
  });

  it("keeps the editor's theme and width in the detached drag preview", async ({
    setupEditor,
    onTestFinished,
    blockDrag,
  }) => {
    const style = document.createElement("style");
    style.textContent = ".bn-editor { min-height: 500px; }";
    document.head.appendChild(style);
    onTestFinished(() => style.remove());
    const { editor, rootNode } = await setupEditor({
      initialContent: [
        {
          id: "table",
          type: "table",
          content: { type: "tableContent", rows: [{ cells: ["A", "B"] }] },
        },
      ],
    });
    const table = editor.domElement!.querySelector('[data-id="table"]')!;
    const drag = await blockDrag.start(table);
    const preview = document.querySelector(".bn-drag-preview")!;
    const previewTable = preview.querySelector('[data-id="table"]')!;

    expect(previewTable.getBoundingClientRect().width).toBe(
      table.getBoundingClientRect().width,
    );
    expect(preview.getBoundingClientRect().height).toBeLessThan(500);
    expect(getComputedStyle(preview.querySelector("td")!).borderTopStyle).toBe(
      "solid",
    );
    expect(preview.getAttribute("data-color-scheme")).toBe(
      rootNode
        .querySelector(".bn-container")!
        .getAttribute("data-color-scheme"),
    );
    await drag.drop(table, true);
  });

  const Item = createBlockSpec(
    {
      type: "item",
      propSchema: {},
      content: "none",
      layoutOnly: true,
      placeable: "namedOnly",
    },
    {
      meta: { draggable: true },
      renderFrame: () => {
        const dom = document.createElement("section");
        const label = document.createElement("div");
        label.className = "item-label";
        label.contentEditable = "false";
        label.textContent = "Item";
        const slot = document.createElement("div");
        dom.append(label, slot);
        return { dom, slot };
      },
    },
  );
  const List = createBlockSpec(
    {
      type: "list",
      propSchema: {},
      content: "none",
      layoutOnly: true,
      children: { allow: ["item"], min: 1 },
    },
    {
      renderFrame: () => {
        const dom = document.createElement("div");
        return { dom, slot: dom };
      },
    },
  );
  const schema = BlockNoteSchema.create().extend({
    blockSpecs: { item: Item(), list: List() },
  });

  function item(id: string, text: string): typeof schema.PartialBlock {
    return {
      id,
      type: "item",
      children: [{ type: "paragraph", content: text }],
    };
  }

  it("reorders named-only blocks without copying their parent layout", async ({
    setupEditor,
    blockDrag,
  }) => {
    const { editor } = await setupEditor({
      schema,
      initialContent: [
        {
          id: "list",
          type: "list",
          children: [
            item("one", "One"),
            item("two", "Two"),
            item("three", "Three"),
          ],
        },
      ],
    });
    const [list] = editor.document;
    const [one, two, three] = list.children;
    const editable = editor.domElement!;

    await blockDrag.move(
      editable.querySelector('[data-id="one"] .item-label')!,
      editable.querySelector('[data-id="three"] .item-label')!,
      true,
    );

    await expect
      .poll(() => editor.document)
      .toEqual([{ ...list, children: [two, one, three] }]);
  });

  it("moves a named-only block between editors without copying its parent layout", async ({
    setupEditor,
    blockDrag,
  }) => {
    const { editor: source } = await setupEditor({
      schema,
      initialContent: [
        {
          id: "source",
          type: "list",
          children: [item("one", "One"), item("two", "Two")],
        },
      ],
    });
    const { editor: destination } = await setupEditor({
      schema,
      initialContent: [
        { id: "destination", type: "list", children: [item("three", "Three")] },
      ],
    });
    const [sourceList] = source.document;
    const [destinationList] = destination.document;
    const [movedItem, remainingItem] = sourceList.children;

    await blockDrag.move(
      source.domElement!.querySelector('[data-id="one"] .item-label')!,
      destination.domElement!.querySelector('[data-id="three"] .item-label')!,
      true,
    );

    await expect
      .poll(() => source.document)
      .toEqual([{ ...sourceList, children: [remainingItem] }]);
    expect(destination.document).toEqual([
      {
        ...destinationList,
        children: [
          {
            ...movedItem,
            id: expect.any(String),
            children: movedItem.children.map((child) => ({
              ...child,
              id: expect.any(String),
            })),
          },
          ...destinationList.children,
        ],
      },
    ]);
  });
});
