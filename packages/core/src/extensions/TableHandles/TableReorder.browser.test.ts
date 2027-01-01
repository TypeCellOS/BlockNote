import { assert, describe, expect } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";
import * as Y from "yjs";

import { blockTable } from "../../blocks/block-table.js";
import { BlockNoteSchema } from "../../blocks/BlockNoteSchema.js";
import {
  defaultBlockSpecs,
  type PartialBlock,
} from "../../blocks/defaultBlocks.js";
import { TableBehaviorExtension } from "../../blocks/Table/TableBehaviorExtension.js";
import { CommentsExtension } from "../../comments/extension.js";
import { DefaultThreadStoreAuth } from "../../comments/threadstore/DefaultThreadStoreAuth.js";
import { createBlockSpec } from "../../schema/index.js";
import { YjsThreadStore } from "../../yjs/comments/YjsThreadStore.js";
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

describe("reordering a two-row table", () => {
  const initialContent = [
    {
      id: "grid",
      type: "table",
      content: {
        type: "tableContent",
        rows: [{ cells: ["A"] }, { cells: ["B"] }],
      },
    },
  ] satisfies PartialBlock[];

  it("does not start a drag when table behavior is disabled", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: "dom",
      initialContent,
      disableExtensions: ["table-behavior"],
    });
    expect(editor.getExtension(TableBehaviorExtension)).toBeUndefined();
    const reorder = editor.getExtension(TableReorderExtension)!;
    const firstCell = editor.domElement!.querySelector("td")!;

    expect(reorder.startDrag(rowSource, centerOf(firstCell))).toBeUndefined();
  });

  it("reports a vetoed drop as unsuccessful and consumes the drag", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { editor } = await setupEditor({ mountType: "dom", initialContent });
    const reorder = editor.getExtension(TableReorderExtension)!;
    const [first, second] = editor.domElement!.querySelectorAll("td");
    const drag = reorder.startDrag(rowSource, centerOf(first));
    assert(drag);
    onTestFinished(editor.onBeforeChange(({ tr }) => !tr.docChanged));

    const result = drag.drop(centerOf(second));

    expect(editor.domElement!.querySelector("td")?.textContent).toBe("A");
    expect(drag.signal.aborted).toBe(true);
    expect(drag.drop(centerOf(second))).toBe(false);
    expect(result).toBe(false);
  });

  it("reports a successful drop inside an editor transaction", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({ mountType: "dom", initialContent });
    const reorder = editor.getExtension(TableReorderExtension)!;
    const [first, second] = editor.domElement!.querySelectorAll("td");
    const drag = reorder.startDrag(rowSource, centerOf(first));
    assert(drag);

    const result = editor.transact(() => drag.drop(centerOf(second)));

    expect(
      Array.from(
        editor.domElement!.querySelectorAll("td"),
        (cell) => cell.textContent,
      ),
    ).toEqual(["B", "A"]);
    expect(drag.signal.aborted).toBe(true);
    expect(result).toBe(true);
  });

  it("clears both drag markers on cancellation when transactions are vetoed", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const { editor } = await setupEditor({ mountType: "dom", initialContent });
    const reorder = editor.getExtension(TableReorderExtension)!;
    const [first, second] = editor.domElement!.querySelectorAll("td");
    const drag = reorder.startDrag(rowSource, centerOf(first));
    assert(drag);
    drag.dragOver(centerOf(second));
    const markers = ".bn-table-drag-source, [data-drop-edge]";
    expect(editor.domElement!.querySelectorAll(markers)).toHaveLength(2);
    onTestFinished(editor.onBeforeChange(() => false));

    drag.abort();

    expect(drag.signal.aborted).toBe(true);
    expect(editor.domElement!.querySelectorAll(markers)).toHaveLength(0);
  });
});

it("#3350: rejects moves through a first-column rowspan and draws valid row drops", async ({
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
                { type: "tableCell", props: { rowspan: 2 }, content: ["A"] },
                { type: "tableCell", content: ["B"] },
                { type: "tableCell", content: ["C"] },
              ],
            },
            { cells: ["D", "E"] },
            { cells: ["F", "G", "H"] },
            { cells: ["I", "J", "K"] },
          ],
        },
      },
    ],
  });
  const body = editor.domElement!.querySelector("tbody")!;
  const reorder = editor.getExtension(TableReorderExtension)!;
  const middleOfMerge = centerOf(body.rows[1].cells[0]);
  expect(
    reorder.startDrag(
      { ...rowSource, source: { row: 1, col: 0 } },
      middleOfMerge,
    ),
  ).toBeUndefined();
  const source = { ...rowSource, source: { row: 2, col: 0 } };
  const pointer = centerOf(body.rows[2].cells[0]);
  const invalidDrag = reorder.startDrag(source, pointer);
  assert(invalidDrag);
  invalidDrag.dragOver(middleOfMerge);
  expect(invalidDrag.getHoveredLocation()).toBeUndefined();
  expect(invalidDrag.drop(middleOfMerge)).toBe(false);
  expect(Array.from(body.rows, (row) => row.textContent)).toEqual([
    "ABC",
    "DE",
    "FGH",
    "IJK",
  ]);

  const drag = reorder.startDrag(source, pointer);
  assert(drag);
  const destination = centerOf(body.rows[3].cells[0]);
  drag.dragOver(destination);
  expect(body.rows[3].cells[0].getAttribute("data-drop-edge")).toBe(
    "row-after",
  );
  expect(drag.drop(destination)).toBe(true);
  expect(Array.from(body.rows, (row) => row.textContent)).toEqual([
    "ABC",
    "DE",
    "IJK",
    "FGH",
  ]);
});

it("#3350: moves a column next to a first-row colspan", async ({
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
                { type: "tableCell", props: { colspan: 2 }, content: ["a"] },
                { type: "tableCell", content: ["c"] },
              ],
            },
            { cells: ["d", "e", "f"] },
            { cells: ["g", "h", "i"] },
          ],
        },
      },
    ],
  });
  const body = editor.domElement!.querySelector("tbody")!;
  const reorder = editor.getExtension(TableReorderExtension)!;
  const source = {
    id: "grid",
    axis: "column",
    source: { row: 1, col: 1 },
  } as const;
  expect(
    reorder.startDrag(source, centerOf(body.rows[1].cells[1])),
  ).toBeUndefined();
  const drag = reorder.startDrag(
    { ...source, source: { row: 1, col: 2 } },
    centerOf(body.rows[1].cells[2]),
  );
  assert(drag);
  const destination = centerOf(body.rows[1].cells[0]);
  drag.dragOver(destination);
  expect(body.rows[0].cells[0].getAttribute("data-drop-edge")).toBe(
    "column-before",
  );
  expect(drag.drop(destination)).toBe(true);
  expect(Array.from(body.rows, (row) => row.textContent)).toEqual([
    "ca",
    "fde",
    "igh",
  ]);
});

it.for(["row", "column"] as const)(
  "#2904: preserves a comment through a %s move and insertion",
  async (axis, { setupEditor, selectText, onTestFinished }) => {
    const doc = new Y.Doc();
    onTestFinished(() => doc.destroy());
    const threadStore = new YjsThreadStore(
      "author",
      doc.getMap("threads"),
      new DefaultThreadStoreAuth("author", "editor"),
    );
    const { editor } = await setupEditor({
      mountType: "dom",
      extensions: [
        CommentsExtension({ threadStore, resolveUsers: async () => [] }),
      ],
      initialContent: [
        {
          id: "grid",
          type: "table",
          content: {
            type: "tableContent",
            rows: [
              { cells: ["Anchor", "Bravo"] },
              { cells: ["Charlie", "Delta"] },
            ],
          },
        },
      ],
    });
    selectText(editor, "Anchor");
    await editor.getExtension(CommentsExtension)!.createThread({
      initialComment: { body: "Review this" },
    });
    const body = editor.domElement!.querySelector("tbody")!;
    const [threadId] = threadStore.getThreads().keys();
    assert(threadId);
    const mark = `[data-bn-thread-id="${threadId}"]`;
    expect(body.rows[0].cells[0].querySelector(mark)?.textContent).toBe(
      "Anchor",
    );

    const reorder = editor.getExtension(TableReorderExtension)!;
    const drag = reorder.startDrag(
      { ...rowSource, axis },
      centerOf(body.rows[0].cells[0]),
    );
    assert(drag);
    const [row, col] = axis === "row" ? [1, 0] : [0, 1];
    expect(drag.drop(centerOf(body.rows[row].cells[col]))).toBe(true);
    expect(body.rows[row].cells[col].querySelector(mark)?.textContent).toBe(
      "Anchor",
    );

    const behavior = editor.getExtension(TableBehaviorExtension)!;
    behavior.insertAtHandle({
      id: "grid",
      axis,
      targetCell: { row: 0, col: 0 },
      side: "before",
    });
    expect(
      body.rows[row + Number(axis === "row")].cells[
        col + Number(axis === "column")
      ].querySelector(mark)?.textContent,
    ).toBe("Anchor");
  },
);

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
