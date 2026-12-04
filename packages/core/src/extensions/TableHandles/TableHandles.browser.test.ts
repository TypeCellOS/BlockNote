import {
  afterEach,
  beforeEach,
  describe,
  expect,
  assert,
} from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { blockTable } from "../../blocks/block-table.js";
import { BlockNoteSchema } from "../../blocks/BlockNoteSchema.js";
import { defaultBlockSpecs } from "../../blocks/defaultBlocks.js";
import { BlockNoteEditor } from "../../editor/BlockNoteEditor.js";
import { createBlockSpec } from "../../schema/index.js";
import { TableHandlesExtension } from "./TableHandles.js";

// Unit tests for the mouse handling in `TableHandlesView`, which decides
// whether the row/column handles should be attached to the cell under the
// cursor. It reads the DOM (`getBoundingClientRect`, node views, hit testing),
// so it runs in the browser suite rather than as a node unit test.

// A custom block which renders a real `<table>` of its own, without having any
// table content in the document. Table cells like these are indistinguishable
// from a table block's cells when only looking at the DOM.
const fakeTableBlock = createBlockSpec(
  {
    type: "fakeTable",
    propSchema: {},
    content: "none",
  },
  {
    render: () => {
      const dom = document.createElement("div");
      dom.className = "fake-table";
      dom.innerHTML =
        "<table><tbody><tr><td>Not a real cell</td></tr></tbody></table>";

      return { dom };
    },
  },
);

// A custom block which embeds a second editor, itself containing a table. The
// nested editor's cells live inside the outer editor's DOM, so they reach the
// outer editor's mouse handlers, but its block IDs are unknown to the outer
// document.
const nestedEditorBlock = createBlockSpec(
  {
    type: "nestedEditor",
    propSchema: {},
    content: "none",
  },
  {
    render: () => {
      const dom = document.createElement("div");
      dom.className = "nested-editor";
      dom.contentEditable = "false";

      const nestedEditor = BlockNoteEditor.create({
        initialContent: [
          {
            id: "nested-table",
            type: "table",
            content: {
              type: "tableContent",
              rows: [{ cells: ["Nested cell"] }],
            },
          },
        ],
      });
      nestedEditor.mount(dom);
      // The nested editor's UI renders at the body, outside its own DOM tree.
      nestedEditor.registerPortalElement(document.body);

      return {
        dom,
        destroy: () => {
          nestedEditor.unregisterPortalElement(document.body);
          nestedEditor.unmount();
        },
      };
    },
  },
);

const schema = BlockNoteSchema.create({
  blockSpecs: {
    ...defaultBlockSpecs,
    blockTable,
    fakeTable: fakeTableBlock(),
    nestedEditor: nestedEditorBlock(),
  },
});

describe("TableHandlesView mouse handling", () => {
  let editor: BlockNoteEditor<any, any, any>;
  let mountPoint: HTMLElement;

  beforeEach(() => {
    mountPoint = document.createElement("div");
    document.body.appendChild(mountPoint);

    editor = BlockNoteEditor.create({
      schema,
      initialContent: [
        {
          id: "table-0",
          type: "table",
          content: {
            type: "tableContent",
            rows: [
              { cells: ["Cell 1", "Cell 2", "Cell 3"] },
              { cells: ["Cell 4", "Cell 5", "Cell 6"] },
            ],
          },
        },
        {
          id: "rich-grid",
          type: "blockTable",
          content: {
            type: "blockTableContent",
            rows: [
              {
                cells: [
                  {
                    type: "blockTableCell",
                    content: [
                      {
                        id: "rich-paragraph",
                        type: "paragraph",
                        content: "Rich cell",
                      },
                      { type: "bulletListItem", content: "List item" },
                      { type: "fakeTable" },
                    ],
                  },
                ],
              },
            ],
          },
        },
        { id: "paragraph-0", type: "paragraph", content: "Paragraph" },
        { id: "fake-table-0", type: "fakeTable" },
        { id: "nested-editor-0", type: "nestedEditor" },
      ],
    }) as BlockNoteEditor<any, any, any>;
    editor.mount(mountPoint);
  });

  afterEach(() => {
    // Detach both editor DOM trees before either view releases the shared
    // TipTap stylesheet. A connected .tiptap host keeps the sheet alive.
    mountPoint.remove();
    try {
      editor.unmount();
    } finally {
      editor._tiptapEditor.destroy();
    }
  });

  function tableHandlesState() {
    return editor.getExtension(TableHandlesExtension)!.store.state;
  }

  function queryElement(selector: string) {
    const element = mountPoint.querySelector<HTMLElement>(selector);
    if (!element) {
      throw new Error(`No element matching "${selector}"`);
    }
    return element;
  }

  // The cell in the (only) real table block, at the given row and column.
  function tableCell(rowIndex: number, colIndex: number) {
    const cell = queryElement(
      `[data-id="table-0"] tbody tr:nth-child(${rowIndex + 1})`,
    ).children[colIndex];
    if (!cell) {
      throw new Error(`No cell at row ${rowIndex}, column ${colIndex}`);
    }
    return cell;
  }

  function dispatchMouseEvent(
    type: "mousemove" | "mousedown" | "mouseup",
    el: Element,
  ) {
    const rect = el.getBoundingClientRect();
    el.dispatchEvent(
      new MouseEvent(type, {
        bubbles: true,
        clientX: rect.left + rect.width / 2,
        clientY: rect.top + rect.height / 2,
      }),
    );
  }

  // Moves the mouse over `el` and asserts the handler survived it. An event
  // listener that throws doesn't propagate the error to `dispatchEvent`'s
  // caller - the browser reports it as an `error` event on `window` instead -
  // so the error has to be picked up from there to be visible to the test.
  function moveMouseOver(el: Element) {
    const errors: unknown[] = [];
    const collectError = (event: ErrorEvent) => {
      errors.push(event.error ?? event.message);
    };

    window.addEventListener("error", collectError);
    try {
      dispatchMouseEvent("mousemove", el);
    } finally {
      window.removeEventListener("error", collectError);
    }

    expect(errors).toEqual([]);
  }

  it("attaches the handles to the hovered cell", () => {
    moveMouseOver(tableCell(1, 1));

    expect(tableHandlesState()).toMatchObject({
      show: true,
      rowIndex: 1,
      colIndex: 1,
      blockId: "table-0",
    });
  });

  it("switches table frames at the same cell indices and ignores nested custom HTML cells", () => {
    const handles = editor.getExtension(TableHandlesExtension)!;
    const richWrapper = '[data-id="rich-grid"] .tableWrapper';
    const richCell = queryElement(`${richWrapper} tr > td`);
    const richListItem = queryElement(
      `${richWrapper} [data-content-type="bulletListItem"]`,
    );

    moveMouseOver(tableCell(0, 0));
    moveMouseOver(richListItem);
    expect(tableHandlesState()).toMatchObject({
      show: true,
      blockId: "rich-grid",
      rowIndex: 0,
      colIndex: 0,
      showAddOrRemoveRowsButton: false,
      showAddOrRemoveColumnsButton: false,
      widgetContainer: queryElement(`${richWrapper} .table-widgets-container`),
      referencePosCell: richCell.getBoundingClientRect(),
      referencePosTable: richCell.closest("tbody")!.getBoundingClientRect(),
    });
    expect(handles.getHoveredTableBlock()).toMatchObject({
      id: "rich-grid",
      type: "blockTable",
    });

    moveMouseOver(queryElement(`${richWrapper} .fake-table td`));
    expect(tableHandlesState()?.show).toBe(false);

    moveMouseOver(richListItem);
    moveMouseOver(tableCell(0, 0));
    expect(tableHandlesState()).toMatchObject({
      show: true,
      blockId: "table-0",
      rowIndex: 0,
      colIndex: 0,
    });
    expect(handles.getHoveredTableBlock()).toMatchObject({
      id: "table-0",
      type: "table",
    });
  });

  it("dismisses existing rich handles when editing is disabled", () => {
    const richCell = queryElement('[data-id="rich-grid"] td');
    moveMouseOver(richCell);
    expect(tableHandlesState()?.show).toBe(true);

    editor.getExtension(TableHandlesExtension)!.freezeHandles();
    editor.isEditable = false;
    expect(tableHandlesState()?.show).toBe(false);

    moveMouseOver(richCell);
    expect(tableHandlesState()?.show).toBe(false);
    const before = editor.document;
    const handles = editor.getExtension(TableHandlesExtension)!;
    handles.addRowOrColumn(0, { orientation: "row", side: "below" });
    expect(handles.removeRowOrColumn(0, "row")).toBe(false);
    expect(editor.document).toEqual(before);

    editor.isEditable = true;
    moveMouseOver(richCell);
    expect(tableHandlesState()?.show).toBe(true);
  });

  it("keeps cell alignment and single-line drag starts inactive on a rich table", () => {
    editor.setTextCursorPosition("rich-paragraph");
    moveMouseOver(queryElement('[data-id="rich-grid"] td'));
    const handles = editor.getExtension(TableHandlesExtension)!;
    const before = editor.document;

    expect(handles.setCellTextAlignment("center")).toBe(false);
    expect(handles.canReorderHoveredHandle("row")).toBe(false);
    expect(handles.canReorderHoveredHandle("column")).toBe(false);
    expect(
      handles.rowDragStart({ dataTransfer: new DataTransfer(), clientY: 0 }),
    ).toBe(false);
    expect(
      handles.colDragStart({ dataTransfer: new DataTransfer(), clientX: 0 }),
    ).toBe(false);

    expect(handles.store.state?.draggingState).toBeUndefined();
    expect(editor.document).toEqual(before);
  });

  it.for([
    { orientation: "row", side: "below" },
    { orientation: "column", side: "right" },
  ] as const)(
    "assigns an ID to the default rich paragraph after inserting a $orientation",
    (action) => {
      moveMouseOver(queryElement('[data-id="rich-grid"] td'));
      const handles = editor.getExtension(TableHandlesExtension)!;
      handles.addRowOrColumn(0, action);

      const table = handles.getHoveredTableBlock();
      assert(table?.type === "blockTable");
      const cell =
        action.orientation === "row"
          ? table.content.rows[1].cells[0]
          : table.content.rows[0].cells[1];
      expect(cell.content).toMatchObject([
        { id: expect.stringMatching(/.+/), type: "paragraph", content: [] },
      ]);
      const [paragraph] = cell.content;
      expect(editor.getBlock(paragraph.id)).toEqual(paragraph);
    },
  );

  it.for(["ltr", "rtl"] as const)(
    "%s adds outside and deletes the spans anchored by rich cells",
    (direction) => {
      editor.insertBlocks(
        [
          {
            id: "spanning-grid",
            type: "blockTable",
            content: {
              type: "blockTableContent",
              rows: [
                {
                  cells: [
                    {
                      type: "blockTableCell",
                      props: { rowspan: 2 },
                      content: [
                        { id: "keep-rich", type: "paragraph", content: "Keep" },
                      ],
                    },
                    { type: "blockTableCell", content: [] },
                    { type: "blockTableCell", content: [] },
                  ],
                },
                {
                  cells: [
                    {
                      type: "blockTableCell",
                      props: { colspan: 2 },
                      content: [
                        {
                          id: "remove-rich",
                          type: "paragraph",
                          content: "Remove",
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          },
        ],
        "rich-grid",
        "after",
      );
      const handles = editor.getExtension(TableHandlesExtension)!;
      const body = queryElement('[data-id="spanning-grid"] tbody');
      body.closest("table")!.dir = direction;
      moveMouseOver(body.children[1].children[0]);
      handles.addRowOrColumn(0, {
        orientation: "column",
        side: direction === "rtl" ? "left" : "right",
      });
      expect(
        Array.from(body.children[1].children, (cell) => cell.textContent),
      ).toEqual(["Remove", ""]);
      expect(editor.getBlock("remove-rich")?.id).toBe("remove-rich");

      moveMouseOver(body.children[1].children[0]);
      expect(handles.removeRowOrColumn(0, "column")).toBe(true);
      expect(editor.getBlock("remove-rich")).toBeUndefined();
      expect(editor.getBlock("keep-rich")?.content).toEqual([
        { type: "text", text: "Keep", styles: {} },
      ]);
      expect(body.children[0].children).toHaveLength(2);

      moveMouseOver(body.children[0].children[0]);
      handles.addRowOrColumn(0, { orientation: "row", side: "below" });
      expect(body.children).toHaveLength(3);
      expect(body.children[1].children).toHaveLength(1);
      expect(body.children[2].children).toHaveLength(2);

      expect(handles.removeRowOrColumn(0, "row")).toBe(true);
      expect(body.children).toHaveLength(1);
      expect(editor.getBlock("keep-rich")).toBeUndefined();
    },
  );

  it("uses the current rich block after earlier edits and stops when the hovered table is removed", () => {
    const handles = editor.getExtension(TableHandlesExtension)!;
    const simple = editor.getBlock("table-0");
    moveMouseOver(queryElement('[data-id="rich-grid"] td'));
    expect(handles.removeRowOrColumn(0, "row")).toBe(false);
    expect(handles.removeRowOrColumn(0, "column")).toBe(false);

    editor.transact(() => {
      editor.insertBlocks(
        [{ type: "paragraph", content: "Before" }],
        "rich-grid",
        "before",
      );
      editor.updateBlock("rich-paragraph", { content: "Updated" });
      handles.addRowOrColumn(0, { orientation: "row", side: "below" });
      const rich = handles.getHoveredTableBlock();
      assert(rich?.type === "blockTable");
      expect(rich.content.rows).toHaveLength(2);
      expect(rich.content.rows[0].cells[0].content[0]).toMatchObject({
        id: "rich-paragraph",
        content: [{ text: "Updated" }],
      });
    });

    moveMouseOver(queryElement('[data-id="rich-grid"] tr:nth-child(2) td'));
    handles.freezeHandles();
    expect(handles.removeRowOrColumn(1, "row")).toBe(true);
    expect(tableHandlesState()?.show).toBe(false);
    moveMouseOver(queryElement('[data-id="rich-grid"] td'));
    expect(tableHandlesState()?.show).toBe(true);
    handles.freezeHandles();

    editor.transact(() => {
      editor.removeBlocks(["rich-grid"]);
      expect(handles.getHoveredTableBlock()).toBeUndefined();
      handles.addRowOrColumn(0, { orientation: "column", side: "right" });
      expect(handles.removeRowOrColumn(0, "row")).toBe(false);
    });
    expect(tableHandlesState()).toBeUndefined();
    moveMouseOver(tableCell(0, 0));
    expect(tableHandlesState()?.blockId).toBe("table-0");
    expect(editor.getBlock("table-0")).toEqual(simple);
  });

  it("adds a simple-table body row with headers and widths in a mixed schema", () => {
    editor.updateBlock("table-0", {
      type: "table",
      content: {
        type: "tableContent",
        headerRows: 1,
        columnWidths: [240, 240],
        rows: [{ cells: ["Plan", "Progress"] }, { cells: ["Launch", "Ready"] }],
      },
    });

    moveMouseOver(queryElement('[data-id="rich-grid"] td'));
    moveMouseOver(tableCell(1, 0));
    const handles = editor.getExtension(TableHandlesExtension)!;
    handles.addRowOrColumn(1, { orientation: "row", side: "below" });

    expect(editor.getBlock("table-0")?.content).toMatchObject({
      headerRows: 1,
      columnWidths: [240, 240],
    });
    const body = queryElement('[data-id="table-0"] tbody');
    expect(Array.from(body.children, (row) => row.textContent)).toEqual([
      "PlanProgress",
      "LaunchReady",
      "",
    ]);
  });

  it("adds and deletes columns at the hovered simple cell's full span", () => {
    editor.updateBlock("table-0", {
      type: "table",
      content: {
        type: "tableContent",
        rows: [
          { cells: ["A", "B", "C", "D"] },
          {
            cells: [
              { type: "tableCell", content: "E" },
              { type: "tableCell", props: { colspan: 2 }, content: ["F"] },
              { type: "tableCell", content: "G" },
            ],
          },
        ],
      },
    });
    const body = queryElement('[data-id="table-0"] tbody');
    const handles = editor.getExtension(TableHandlesExtension)!;
    moveMouseOver(tableCell(1, 1));

    handles.addRowOrColumn(1, { orientation: "column", side: "right" });
    expect(
      Array.from(body.children[0].children, (cell) => cell.textContent),
    ).toEqual(["A", "B", "C", "", "D"]);

    moveMouseOver(tableCell(1, 1));
    expect(handles.removeRowOrColumn(1, "column")).toBe(true);
    expect(
      Array.from(body.children[0].children, (cell) => cell.textContent),
    ).toEqual(["A", "", "D"]);
    expect(body.children[1].textContent).toBe("EG");
  });

  it("only offers the add/remove buttons on the last row and column", () => {
    moveMouseOver(tableCell(0, 0));

    expect(tableHandlesState()).toMatchObject({
      showAddOrRemoveRowsButton: false,
      showAddOrRemoveColumnsButton: false,
    });

    moveMouseOver(tableCell(1, 2));

    expect(tableHandlesState()).toMatchObject({
      showAddOrRemoveRowsButton: true,
      showAddOrRemoveColumnsButton: true,
    });
  });

  it("hides the handles when the mouse leaves the table", () => {
    moveMouseOver(tableCell(0, 0));
    expect(tableHandlesState()?.show).toBe(true);

    moveMouseOver(queryElement('[data-id="paragraph-0"]'));

    expect(tableHandlesState()?.show).toBe(false);
  });

  it("hides the handles while text is being selected with the mouse", () => {
    moveMouseOver(tableCell(0, 0));
    expect(tableHandlesState()?.show).toBe(true);

    const cell = tableCell(0, 0);
    dispatchMouseEvent("mousedown", cell);
    try {
      moveMouseOver(tableCell(0, 1));
      expect(tableHandlesState()?.show).toBe(false);
    } finally {
      dispatchMouseEvent("mouseup", cell);
    }
  });

  it("keeps the handles on the same cell while frozen", () => {
    moveMouseOver(tableCell(0, 0));
    editor.getExtension(TableHandlesExtension)!.freezeHandles();

    moveMouseOver(tableCell(1, 2));

    expect(tableHandlesState()).toMatchObject({
      show: true,
      rowIndex: 0,
      colIndex: 0,
    });

    editor.getExtension(TableHandlesExtension)!.unfreezeHandles();
    moveMouseOver(tableCell(1, 2));

    expect(tableHandlesState()).toMatchObject({
      show: true,
      rowIndex: 1,
      colIndex: 2,
    });
  });

  it("does not show the handles when the editor is not editable", () => {
    editor.isEditable = false;

    moveMouseOver(tableCell(0, 0));

    expect(tableHandlesState()?.show).toBeFalsy();
  });

  // Regression test for https://github.com/TypeCellOS/BlockNote/issues/2964.
  // The hovered block used to be treated as a table as soon as the schema had
  // a table block in it, so a custom block rendering a `<table>` ended up on
  // the table path and crashed on its (absent) table content.
  it("ignores cells of a custom block that renders its own table", () => {
    moveMouseOver(queryElement(".fake-table td"));

    expect(tableHandlesState()?.show).toBeFalsy();
  });

  it("hides the handles when moving from a table onto a custom block's table", () => {
    moveMouseOver(tableCell(0, 0));
    expect(tableHandlesState()?.show).toBe(true);

    moveMouseOver(queryElement(".fake-table td"));

    expect(tableHandlesState()?.show).toBe(false);
  });

  // The other half of #2964: the hovered cell belongs to a nested editor, so
  // its block ID cannot be resolved in the outer editor's document. That used
  // to throw `Block with ID <id> not found` on every mouse move.
  it("ignores table cells belonging to a nested editor", () => {
    moveMouseOver(queryElement(".nested-editor td"));

    expect(tableHandlesState()?.show).toBeFalsy();
  });

  it("hides the handles when moving from a table onto a nested editor's table", () => {
    moveMouseOver(tableCell(0, 0));
    expect(tableHandlesState()?.show).toBe(true);

    moveMouseOver(queryElement(".nested-editor td"));

    expect(tableHandlesState()?.show).toBe(false);
  });

  // The table's position is captured when the handles attach to a cell, but
  // the table shifts whenever content before it changes - a collaborator or an
  // extension editing while a handle menu sits open, say. Acting on the handles
  // afterwards used to resolve the stale position, landing in the wrong node.
  it.for([
    ["above", ["", "Cell 1", "Cell 4"]],
    ["below", ["Cell 1", "", "Cell 4"]],
  ] as const)(
    "adds a row %s after the hovered table moves",
    ([side, firstColumn]) => {
      moveMouseOver(tableCell(0, 0));

      editor.insertBlocks(
        [{ type: "paragraph", content: "Inserted" }],
        "table-0",
        "before",
      );

      editor
        .getExtension(TableHandlesExtension)!
        .addRowOrColumn(0, { orientation: "row", side });

      const cells = mountPoint.querySelectorAll(
        '[data-id="table-0"] tbody tr > td:first-child',
      );
      expect(Array.from(cells, ({ textContent }) => textContent)).toEqual(
        firstColumn,
      );
    },
  );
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
      content: [{ content: "Merged" }, { type: "fakeTable" as const }],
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
    const handles = editor.getExtension(TableHandlesExtension)!;
    const table = editor.domElement!.querySelector<HTMLTableElement>("table")!;
    const from = table.rows[0].cells[0];
    const blocked =
      axis === "row" ? table.rows[1].cells[0] : table.rows[0].cells[1];
    const mergedCell = table.rows[1].cells[1];
    const nestedCell = mergedCell.querySelector("td")!;
    const dataTransfer = new DataTransfer();
    const origin = from.getBoundingClientRect();
    onTestFinished(() => handles.dragEnd());
    from.dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
    expect(handles.canReorderHoveredHandle(axis)).toBe(true);
    expect(
      axis === "row"
        ? handles.rowDragStart({ dataTransfer, clientY: origin.y })
        : handles.colDragStart({ dataTransfer, clientX: origin.x }),
    ).toBe(true);

    function drag(type: "dragover" | "drop", cell: Element) {
      const rect = cell.getBoundingClientRect();
      cell.dispatchEvent(
        new DragEvent(type, {
          bubbles: true,
          cancelable: true,
          dataTransfer,
          clientX: rect.x + rect.width / 2,
          clientY: rect.y + rect.height / 2,
        }),
      );
    }

    drag("dragover", blocked);
    expect(table.querySelector(".bn-table-drop-cursor")).toBeNull();
    // The pointer can be over a nested HTML table in the owning grid's cell.
    drag("dragover", nestedCell);
    expect(mergedCell.querySelector(".bn-table-drop-cursor")).not.toBeNull();
    drag("dragover", from);
    expect(table.querySelector(".bn-table-drop-cursor")).toBeNull();
    // Native drag can enter the destination and drop before another dragover.
    drag("drop", nestedCell);
    handles.dragEnd();

    const movedCell =
      axis === "row" ? table.rows[2].cells[0] : table.rows[0].cells[2];
    expect(movedCell.textContent).toBe("ParagraphList");
    expect(table.querySelector(".bn-table-drop-cursor")).toBeNull();
    expect(handles.store.state?.draggingState).toBeUndefined();
    editor.setTextCursorPosition("dragged-list", "end");
    editor.focus();
    await userEvent.keyboard("!");
    expect(movedCell.textContent).toBe("ParagraphList!");
  },
);
