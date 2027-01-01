import { BlockNoteSchema } from "@blocknote/core";
import "@blocknote/core/style.css";
import { describe, expect, vi } from "vite-plus/test";

import { withMultiColumn } from "../../blocks/schema.js";

const schema = withMultiColumn(BlockNoteSchema.create());

const paragraph = (id: string) => ({
  id,
  type: "paragraph" as const,
  content: id,
});

const editorOptions = {
  mountType: "dom" as const,
  schema,
  initialContent: [
    {
      id: "list",
      type: "columnList" as const,
      children: [
        {
          id: "long",
          type: "column" as const,
          children: [paragraph("a"), paragraph("b"), paragraph("c")],
        },
        {
          id: "short",
          type: "column" as const,
          children: [paragraph("d")],
        },
      ],
    },
  ],
  uploadFile: async () => "https://example.com/test.txt",
};

function dropFileAt(x: number, y: number) {
  const dataTransfer = new DataTransfer();
  dataTransfer.items.add(
    new File(["test"], "test.txt", { type: "text/plain" }),
  );
  document.elementFromPoint(x, y)!.dispatchEvent(
    new DragEvent("drop", {
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: y,
      dataTransfer,
    }),
  );
}

describe("Dropping a file among columns", () => {
  it.for([
    { column: "short", columns: ["a b c", "d file"] },
    { column: "long", columns: ["a b c file", "d"] },
  ] as const)(
    "goes below the last block of the $column column",
    async ({ column, columns }, { setupEditor }) => {
      const { editor } = await setupEditor(editorOptions);
      const { left, width, bottom } = editor
        .domElement!.querySelector(`[data-id="${column}"]`)!
        .getBoundingClientRect();

      dropFileAt(left + width / 2, bottom - 4);

      await expect
        .poll(() =>
          editor
            .getBlock("list")!
            .children.map((child) =>
              child.children
                .map((block) => (block.type === "file" ? "file" : block.id))
                .join(" "),
            ),
        )
        .toEqual(columns);
    },
  );

  it("goes above the first block when dropped just before a column", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor(editorOptions);
    let beforeColumn = -1;
    editor.prosemirrorState.doc.descendants((node, pos) => {
      if (node.attrs.id === "short") {
        beforeColumn = pos;
      }
    });
    // Which point resolves here depends on the browser and the layout.
    vi.spyOn(editor.prosemirrorView, "posAtCoords").mockReturnValue({
      pos: beforeColumn,
      inside: -1,
      affinity: 1,
    });
    const { left, top } = editor
      .domElement!.querySelector('[data-id="short"]')!
      .getBoundingClientRect();

    dropFileAt(left + 1, top + 1);

    await expect
      .poll(() => editor.getBlock("short")!.children)
      .toMatchObject([{ type: "file" }, { id: "d" }]);
  });
});
