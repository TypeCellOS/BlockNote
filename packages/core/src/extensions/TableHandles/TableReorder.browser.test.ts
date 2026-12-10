import { assert, expect } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { blockTable } from "../../blocks/block-table.js";
import { BlockNoteSchema } from "../../blocks/BlockNoteSchema.js";
import { defaultBlockSpecs } from "../../blocks/defaultBlocks.js";
import { createBlockSpec } from "../../schema/index.js";
import { TableHandlesExtension } from "./TableHandles.js";
import { TableReorderExtension } from "./TableReorder.js";

const nestedTable = createBlockSpec(
  { type: "nestedTable", propSchema: {}, content: "none" },
  {
    render: () => {
      const dom = document.createElement("div");
      dom.innerHTML = "<table><tbody><tr><td>Nested</td></tr></tbody></table>";
      return { dom };
    },
  },
);

const schema = BlockNoteSchema.create({
  blockSpecs: { ...defaultBlockSpecs, blockTable, nestedTable: nestedTable() },
});

const rowSource = {
  id: "grid",
  axis: "row",
  source: { row: 0, col: 0 },
} as const;

function centerOf(cell: Element) {
  const bounds = cell.getBoundingClientRect();
  return {
    clientX: bounds.x + bounds.width / 2,
    clientY: bounds.y + bounds.height / 2,
  };
}

it("rejects drag starts for a rich table with only one line per axis", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    schema,
    initialContent: [
      {
        id: "grid",
        type: "blockTable",
        content: {
          type: "blockTableContent",
          rows: [{ cells: [{ type: "blockTableCell" }] }],
        },
      },
    ],
  });
  const reorder = editor.getExtension(TableReorderExtension)!;
  const before = editor.document;

  for (const axis of ["row", "column"] as const) {
    expect(
      reorder.startDrag({ ...rowSource, axis }, { clientX: 0, clientY: 0 }),
    ).toBeUndefined();
  }
  expect(reorder.store.state).toBeUndefined();
  expect(editor.document).toEqual(before);
});

it("aborts an active drag when the editor unmounts", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    initialContent: [
      {
        id: "grid",
        type: "table",
        content: {
          type: "tableContent",
          rows: [{ cells: ["First"] }, { cells: ["Second"] }],
        },
      },
    ],
  });
  const reorder = editor.getExtension(TableReorderExtension)!;
  const drag = reorder.startDrag(rowSource, { clientX: 0, clientY: 0 });
  assert(drag);

  editor.unmount();

  expect(drag.signal.aborted).toBe(true);
  expect(reorder.store.state).toBeUndefined();
});

it("clears the active drag when editing is locked", async ({ setupEditor }) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    initialContent: [
      {
        id: "grid",
        type: "table",
        content: {
          type: "tableContent",
          rows: [{ cells: ["First"] }, { cells: ["Second"] }],
        },
      },
    ],
  });
  const reorder = editor.getExtension(TableReorderExtension)!;
  const editorDOM = editor.domElement!;
  const cells = editorDOM.querySelectorAll("td");
  const drag = reorder.startDrag(rowSource, centerOf(cells[0]));
  assert(drag);
  const destination = centerOf(cells[1]);
  drag.dragOver(destination);
  expect(editorDOM.querySelector(".bn-table-drop-cursor")).not.toBeNull();

  const release = editor.acquireEditingLock();
  try {
    expect(drag.signal.aborted).toBe(true);
    expect(reorder.store.state).toBeUndefined();
    expect(editorDOM.querySelector(".bn-table-drag-source")).toBeNull();
    expect(drag.drop(destination)).toBe(false);
  } finally {
    release();
  }
});

it("does not commit a stale drop if an abort listener edits the source", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    initialContent: [
      {
        id: "grid",
        type: "table",
        content: {
          type: "tableContent",
          rows: [{ cells: ["First"] }, { cells: ["Second"] }],
        },
      },
    ],
  });
  const reorder = editor.getExtension(TableReorderExtension)!;
  const table = editor.domElement!.querySelector("table")!;
  const start = centerOf(table.rows[0].cells[0]);
  const destination = centerOf(table.rows[1].cells[0]);
  const drag = reorder.startDrag(rowSource, start);
  assert(drag);

  let startedDuringDrop = false;
  drag.signal.addEventListener("abort", () => {
    editor.updateBlock("grid", {
      type: "table",
      content: {
        type: "tableContent",
        rows: [{ cells: ["Edited"] }, { cells: ["Second"] }],
      },
    });
    startedDuringDrop = !!reorder.startDrag(rowSource, start);
  });

  expect(drag.drop(destination)).toBe(false);
  expect(startedDuringDrop).toBe(false);
  expect(table.textContent).toBe("EditedSecond");
  expect(reorder.store.state).toBeUndefined();
  const next = reorder.startDrag(rowSource, start);
  assert(next);
  next.abort();
});

it("keeps the drag markers aligned as the source table scrolls", async ({
  setupEditor,
  onTestFinished,
}) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    disableExtensions: ["tableHandles"],
    initialContent: [
      {
        id: "grid",
        type: "table",
        content: {
          type: "tableContent",
          columnWidths: [100, 100, 100],
          rows: [{ cells: ["First", "Second", "Third"] }],
        },
      },
    ],
  });
  const style = document.createElement("style");
  onTestFinished(() => style.remove());
  style.textContent = `
    .bn-editor [data-id="grid"] .tableWrapper { max-width: 190px; }
    .bn-editor [data-id="grid"] table { min-width: 300px; }
  `;
  document.head.append(style);

  const reorder = editor.getExtension(TableReorderExtension)!;
  const editorDOM = editor.domElement!;
  const wrapper = editorDOM.querySelector<HTMLElement>(".tableWrapper");
  const cells = editorDOM.querySelectorAll("td");
  assert(wrapper);
  expect(wrapper.scrollWidth).toBeGreaterThan(wrapper.clientWidth);
  const drag = reorder.startDrag(
    { ...rowSource, axis: "column" },
    centerOf(cells[0]),
  );
  assert(drag);
  drag.dragOver(centerOf(cells[1]));
  const shade = editorDOM.querySelector(".bn-table-drag-source");
  const cursor = editorDOM.querySelector(".bn-table-drop-cursor");
  expect(shade).toBe(cells[0]);
  expect(cursor).toBe(cells[1]);

  const originalLeft = cells[0].getBoundingClientRect().left;
  wrapper.scrollLeft = 60;

  const cellLeft = cells[0].getBoundingClientRect().left;
  expect(cellLeft).toBeLessThan(originalLeft);
  expect(cells[0].matches(".bn-table-drag-source")).toBe(true);
  expect(cells[1].getAttribute("data-drop-edge")).toBe("column-after");
  expect(drag.getHoveredLocation()).toEqual({ row: 0, col: 1 });
});

it("aborts without moving rows if the editor DOM is detached at drop", async ({
  setupEditor,
  onTestFinished,
}) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    initialContent: [
      {
        id: "grid",
        type: "table",
        content: {
          type: "tableContent",
          rows: [{ cells: ["First"] }, { cells: ["Second"] }],
        },
      },
    ],
  });
  const reorder = editor.getExtension(TableReorderExtension)!;
  const editorDOM = editor.domElement!;
  const parent = editorDOM.parentElement;
  assert(parent);
  const table = editorDOM.querySelector("table")!;
  const drag = reorder.startDrag(rowSource, centerOf(table.rows[0].cells[0]));
  assert(drag);
  const destination = centerOf(table.rows[1].cells[0]);
  onTestFinished(() => {
    parent.append(editorDOM);
  });
  editorDOM.remove();

  expect(drag.drop(destination)).toBe(false);
  expect(drag.signal.aborted).toBe(true);
  expect(table.textContent).toBe("FirstSecond");
  expect(reorder.store.state).toBeUndefined();
  expect(editorDOM.querySelector(".bn-table-drag-source")).toBeNull();
});

it("previews the full merged row strip and clears it on cancellation", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    initialContent: [
      {
        id: "grid",
        type: "table",
        content: {
          type: "tableContent",
          rows: [
            {
              cells: [
                { type: "tableCell", props: { rowspan: 2 }, content: "A" },
                { type: "tableCell", content: "B" },
              ],
            },
            { cells: ["C"] },
            { cells: ["D", "E"] },
          ],
        },
      },
    ],
  });
  const reorder = editor.getExtension(TableReorderExtension)!;
  const editorDOM = editor.domElement!;
  const table = editorDOM.querySelector("table")!;
  const source = table.rows[0].cells[0];
  const point = centerOf(source);
  const drag = reorder.startDrag(
    rowSource,
    new DragEvent("dragstart", { ...point, dataTransfer: new DataTransfer() }),
  );
  assert(drag);

  const preview = document.querySelector(".bn-table-drag-preview");
  expect(preview?.textContent).toBe("ABC");
  expect(preview?.querySelector("td")?.rowSpan).toBe(2);
  const shades = editorDOM.querySelectorAll(".bn-table-drag-source");
  expect(Array.from(shades)).toEqual(
    Array.from(table.querySelectorAll("td")).slice(0, 3),
  );

  drag.abort();

  expect(drag.signal.aborted).toBe(true);
  expect(preview?.isConnected).toBe(false);
  expect(editorDOM.querySelector(".bn-table-drag-source")).toBeNull();
  expect(table.textContent).toBe("ABCDE");

  const next = reorder.startDrag(
    rowSource,
    new DragEvent("dragstart", { ...point, dataTransfer: new DataTransfer() }),
  );
  assert(next);
  drag.abort();
  expect(drag.drop(point)).toBe(false);
  expect(next.signal.aborted).toBe(false);

  source.dispatchEvent(new DragEvent("dragend", { bubbles: true }));
  expect(next.signal.aborted).toBe(true);
  expect(editorDOM.querySelector(".bn-table-drag-source")).toBeNull();
});

it("keeps a custom drag active across scroll dismissal and edits above the table", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    initialContent: [
      {
        id: "grid",
        type: "table",
        content: {
          type: "tableContent",
          rows: [{ cells: ["First"] }, { cells: ["Second"] }],
        },
      },
    ],
  });
  const handles = editor.getExtension(TableHandlesExtension)!;
  const reorder = editor.getExtension(TableReorderExtension)!;
  const table = editor.domElement!.querySelector("table")!;
  table.rows[0].cells[0].dispatchEvent(
    new MouseEvent("mousemove", { bubbles: true }),
  );
  const drag = reorder.startDrag(rowSource, { clientX: 0, clientY: 0 });
  assert(drag);

  handles.dismissHandles();
  drag.dragOver(centerOf(table.rows[1].cells[0]));
  expect(table.rows[1].cells[0].getAttribute("data-drop-edge")).toBe(
    "row-after",
  );
  editor.insertBlocks([{ content: "Inserted" }], "grid", "before");
  const point = centerOf(table.rows[1].cells[0]);
  drag.dragOver(point);
  expect(table.rows[1].cells[0].getAttribute("data-drop-edge")).toBe(
    "row-after",
  );

  expect(drag.signal.aborted).toBe(false);
  expect(handles.store.state).toMatchObject({
    kind: "hover",
    cell: { row: 0 },
  });
  expect(reorder.store.state?.anchorCell).toEqual({ row: 1, col: 0 });
  expect(drag.getHoveredLocation()).toEqual({ row: 1, col: 0 });

  editor.updateBlock("grid", {
    type: "table",
    content: {
      type: "tableContent",
      rows: [{ cells: ["Edited"] }, { cells: ["Second"] }],
    },
  });

  expect(drag.signal.aborted).toBe(true);
  expect(drag.getHoveredLocation()).toBeUndefined();
  expect(drag.drop(point)).toBe(false);
  expect(editor.domElement!.querySelector(".bn-table-drop-cursor")).toBeNull();
  expect(table.textContent).toBe("EditedSecond");
});

it("aborts a drag when a block inside its source table changes", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    schema,
    initialContent: [
      {
        id: "grid",
        type: "blockTable",
        content: {
          type: "blockTableContent",
          rows: [
            {
              cells: [
                {
                  type: "blockTableCell",
                  content: [{ id: "nested-paragraph", content: "First" }],
                },
              ],
            },
            { cells: [{ type: "blockTableCell" }] },
          ],
        },
      },
    ],
  });
  const reorder = editor.getExtension(TableReorderExtension)!;
  const drag = reorder.startDrag(rowSource, { clientX: 0, clientY: 0 });
  assert(drag);

  editor.updateBlock("nested-paragraph", { content: "Edited" });

  expect(drag.signal.aborted).toBe(true);
  expect(reorder.store.state).toBeUndefined();
});

it.for(["row", "column"] as const)(
  "drags a rich %s past a merged cell and keeps the moved list editable",
  async (axis, { setupEditor, onTestFinished }) => {
    const source = {
      type: "blockTableCell" as const,
      content: [
        {
          id: "dragged-paragraph",
          type: "paragraph" as const,
          content: "Paragraph",
        },
        {
          id: "dragged-list",
          type: "bulletListItem" as const,
          content: "List",
        },
      ],
    };
    const merged = {
      type: "blockTableCell" as const,
      props: axis === "row" ? { rowspan: 2 } : { colspan: 2 },
      content: [{ content: "Merged" }, { type: "nestedTable" as const }],
    };
    const [target, x, z] = ["Target", "X", "Z"].map((content) => ({
      type: "blockTableCell" as const,
      content: [{ content }],
    }));
    const { editor } = await setupEditor({
      mountType: "dom",
      schema,
      initialContent: [
        {
          id: "grid",
          type: "blockTable",
          content: {
            type: "blockTableContent",
            rows:
              axis === "row"
                ? [
                    { cells: [source, x] },
                    { cells: [target, merged] },
                    { cells: [z] },
                  ]
                : [{ cells: [source, target, z] }, { cells: [x, merged] }],
          },
        },
      ],
    });
    const reorder = editor.getExtension(TableReorderExtension)!;
    const editorDOM = editor.domElement!;
    const table = editorDOM.querySelector("table")!;
    const from = table.rows[0].cells[0];
    const blocked =
      axis === "row" ? table.rows[1].cells[0] : table.rows[0].cells[1];
    const mergedCell = table.rows[1].cells[1];
    const nestedCell = mergedCell.querySelector("td")!;
    const dataTransfer = new DataTransfer();
    const handle = reorder.startDrag(
      { ...rowSource, axis },
      new DragEvent("dragstart", { ...centerOf(from), dataTransfer }),
    );
    assert(handle);
    onTestFinished(() => handle.abort());

    expect(editorDOM.querySelectorAll(".bn-table-drag-source")).toHaveLength(2);
    const preview = document.querySelector(".bn-table-drag-preview");
    expect(
      preview?.querySelector('[data-content-type="bulletListItem"]'),
    ).not.toBeNull();
    expect(preview?.textContent).toBe("ParagraphListX");
    expect(preview?.querySelector(".bn-table-drag-source")).toBeNull();

    function drag(type: "dragover" | "drop", cell: Element) {
      cell.dispatchEvent(
        new DragEvent(type, {
          bubbles: true,
          cancelable: true,
          dataTransfer,
          ...centerOf(cell),
        }),
      );
    }

    drag("dragover", blocked);
    expect(editorDOM.querySelector(".bn-table-drop-cursor")).toBeNull();
    expect(editorDOM.querySelectorAll(".bn-table-drag-source")).toHaveLength(2);
    expect(handle.getHoveredLocation()).toBeUndefined();
    // The pointer can be over a nested HTML table in the owning grid's cell.
    drag("dragover", nestedCell);
    expect(handle.getHoveredLocation()).toEqual({ row: 1, col: 1 });
    expect(mergedCell.getAttribute("data-drop-edge")).toBe(`${axis}-after`);
    drag("dragover", from);
    expect(editorDOM.querySelector(".bn-table-drop-cursor")).toBeNull();
    // Native drag can enter the destination and drop before another dragover.
    drag("drop", nestedCell);
    expect(preview?.isConnected).toBe(false);
    expect(handle.signal.aborted).toBe(true);

    const movedCell =
      axis === "row" ? table.rows[2].cells[0] : table.rows[0].cells[2];
    expect(movedCell.textContent).toBe("ParagraphList");
    expect(editorDOM.querySelector(".bn-table-drop-cursor")).toBeNull();
    expect(editorDOM.querySelector(".bn-table-drag-source")).toBeNull();
    expect(reorder.store.state).toBeUndefined();
    editor.setTextCursorPosition("dragged-list", "end");
    editor.focus();
    await userEvent.keyboard("!");
    expect(movedCell.textContent).toBe("ParagraphList!");
  },
);
