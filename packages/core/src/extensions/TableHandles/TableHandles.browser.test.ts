import {
  afterEach,
  assert,
  beforeEach,
  describe,
  expect,
  vi,
} from "vite-plus/test";

import { blockTable } from "../../blocks/block-table.js";
import { BlockNoteSchema } from "../../blocks/BlockNoteSchema.js";
import { defaultBlockSpecs } from "../../blocks/defaultBlocks.js";
import { TableBehaviorExtension } from "../../blocks/Table/TableBehaviorExtension.js";
import { BlockNoteEditor } from "../../editor/BlockNoteEditor.js";
import { createBlockSpec } from "../../schema/index.js";
import { TableHandlesExtension } from "./TableHandles.js";

// Unit tests for mouse handling in the table handles extension, which decides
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

describe("table menu targets across document changes", () => {
  function hoverCell(cell: HTMLTableCellElement) {
    const bounds = cell.getBoundingClientRect();
    cell.dispatchEvent(
      new MouseEvent("mousemove", {
        bubbles: true,
        clientX: bounds.left + bounds.width / 2,
        clientY: bounds.top + bounds.height / 2,
      }),
    );
  }

  it("keeps a simple cell's menu open when a paragraph is prepended inside it", async ({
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
            rows: [{ cells: ["Anchor"] }],
          },
        },
      ],
    });
    const cell = editor.domElement!.querySelector("td");
    assert(cell);
    hoverCell(cell);
    const handles = editor.getExtension(TableHandlesExtension)!;
    const menu = handles.openMenu("cell");
    assert(menu);

    editor.transact((tr) => {
      // The block API flattens simple cells to one paragraph.
      const { tableCell, tableParagraph } = tr.doc.type.schema.nodes;
      tr.doc.descendants((node, pos) => {
        if (node.type !== tableCell) {
          return true;
        }
        tr.insert(
          pos + 1,
          tableParagraph.createChecked(
            undefined,
            tableCell.schema.text("Prepended"),
          ),
        );
        return false;
      });
    });

    expect(editor.domElement!.querySelector("td")?.textContent).toBe(
      "PrependedAnchor",
    );
    expect(handles.getMenuTarget(menu)).toEqual({
      id: "grid",
      axis: "cell",
      targetCell: { row: 0, col: 0 },
    });
  });

  it("keeps a rich cell's menu open when a block is prepended inside it", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      schema,
      mountType: "dom",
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
                    content: [
                      { id: "anchor", type: "paragraph", content: "Anchor" },
                    ],
                  },
                ],
              },
            ],
          },
        },
      ],
    });
    const cell = editor.domElement!.querySelector("td");
    assert(cell);
    hoverCell(cell);
    const handles = editor.getExtension(TableHandlesExtension)!;
    const menu = handles.openMenu("cell");
    assert(menu);

    editor.insertBlocks(
      [{ type: "paragraph", content: "Prepended" }],
      "anchor",
      "before",
    );

    expect(editor.domElement!.querySelector("td")?.textContent).toBe(
      "PrependedAnchor",
    );
    expect(handles.getMenuTarget(menu)).toEqual({
      id: "grid",
      axis: "cell",
      targetCell: { row: 0, col: 0 },
    });
  });
});

describe("table handles mouse handling", () => {
  let editor: typeof schema.BlockNoteEditor;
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

    const state = tableHandlesState();
    expect(state).toMatchObject({
      kind: "hover",
      cell: { row: 1, col: 1 },
      blockId: "table-0",
    });

    moveMouseOver(tableCell(1, 1));
    expect(tableHandlesState()).toBe(state);

    moveMouseOver(tableCell(1, 2));
    expect(tableHandlesState()).toMatchObject({ cell: { row: 1, col: 2 } });
  });

  it("switches table frames at the same cell indices and ignores nested custom HTML cells", () => {
    const richWrapper = '[data-id="rich-grid"] .tableWrapper';
    const richListItem = queryElement(
      `${richWrapper} [data-content-type="bulletListItem"]`,
    );

    moveMouseOver(tableCell(0, 0));
    moveMouseOver(richListItem);
    expect(tableHandlesState()).toMatchObject({
      kind: "hover",
      blockId: "rich-grid",
      cell: { row: 0, col: 0 },
      edges: { row: true, column: true },
    });

    moveMouseOver(queryElement(`${richWrapper} .fake-table td`));
    expect(tableHandlesState()).toBeUndefined();

    moveMouseOver(richListItem);
    moveMouseOver(tableCell(0, 0));
    expect(tableHandlesState()).toMatchObject({
      kind: "hover",
      blockId: "table-0",
      cell: { row: 0, col: 0 },
    });
  });

  it.for(["read-only", "editing lock"] as const)(
    "dismisses existing rich handles when editing is disabled by %s",
    (mode) => {
      const richCell = queryElement('[data-id="rich-grid"] td');
      moveMouseOver(richCell);
      expect(tableHandlesState()?.kind).toBe("hover");

      editor.getExtension(TableHandlesExtension)!.openMenu("cell");
      const release =
        mode === "editing lock" ? editor.acquireEditingLock() : undefined;
      if (!release) {
        editor.isEditable = false;
      }
      expect(tableHandlesState()).toBeUndefined();

      moveMouseOver(richCell);
      expect(tableHandlesState()).toBeUndefined();

      if (release) {
        release();
      } else {
        editor.isEditable = true;
      }
      moveMouseOver(richCell);
      expect(tableHandlesState()?.kind).toBe("hover");
    },
  );

  it("dismisses a menu when its cell or table is removed", () => {
    const handles = editor.getExtension(TableHandlesExtension)!;
    const firstRow = { cells: [{ type: "blockTableCell" as const }] };
    editor.updateBlock("rich-grid", {
      type: "blockTable",
      content: { type: "blockTableContent", rows: [firstRow, firstRow] },
    });
    moveMouseOver(queryElement('[data-id="rich-grid"] tr:nth-child(2) td'));
    handles.openMenu("row");
    expect(tableHandlesState()).toMatchObject({
      kind: "menu",
      blockId: "rich-grid",
      cell: { row: 1, col: 0 },
    });
    editor.updateBlock("rich-grid", {
      type: "blockTable",
      content: { type: "blockTableContent", rows: [firstRow] },
    });
    expect(tableHandlesState()).toBeUndefined();

    moveMouseOver(queryElement('[data-id="rich-grid"] td'));
    expect(tableHandlesState()?.kind).toBe("hover");
    handles.openMenu("column");
    editor.removeBlocks(["rich-grid"]);
    expect(tableHandlesState()).toBeUndefined();
    moveMouseOver(tableCell(0, 0));
    expect(tableHandlesState()?.blockId).toBe("table-0");
  });

  it("only offers the add/remove buttons on the last row and column", () => {
    moveMouseOver(tableCell(0, 0));

    expect(tableHandlesState()).toMatchObject({
      edges: { row: false, column: false },
    });

    moveMouseOver(tableCell(1, 2));

    expect(tableHandlesState()).toMatchObject({
      edges: { row: true, column: true },
    });
  });

  it("restores cell edges after moving over the wrapper inside the table bounds", () => {
    const cell = tableCell(1, 2);
    moveMouseOver(cell);
    const wrapper = queryElement('[data-id="table-0"] .tableWrapper');
    const bounds = cell.getBoundingClientRect();
    wrapper.dispatchEvent(
      new MouseEvent("mousemove", {
        bubbles: true,
        clientX: bounds.left + bounds.width / 2,
        clientY: bounds.top + bounds.height / 2,
      }),
    );
    expect(tableHandlesState()).toMatchObject({
      cell: { row: 1, col: 2 },
      edges: { row: false, column: false },
    });

    moveMouseOver(cell);
    expect(tableHandlesState()).toMatchObject({
      edges: { row: true, column: true },
    });
  });

  it("rejects one-shot edge edits while a menu is pinned, including a captured click", () => {
    moveMouseOver(tableCell(1, 2));
    const handles = editor.getExtension(TableHandlesExtension)!;
    const click = handles.getEdgeResize("row")!;
    handles.openMenu("row");

    expect(handles.getEdgeResize("row")).toBeUndefined();
    expect(click(1)).toBe(false);
    expect(queryElement('[data-id="table-0"] tbody').children).toHaveLength(2);
  });

  it("uses merged cell spans for edge handles and refreshes them after a split", () => {
    editor.updateBlock("table-0", {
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
        ],
      },
    });

    moveMouseOver(tableCell(1, 0));
    expect(tableHandlesState()).toMatchObject({
      cell: { row: 1, col: 0 },
      edges: { row: true, column: true },
    });

    moveMouseOver(tableCell(0, 0));
    expect(tableHandlesState()).toMatchObject({
      edges: { row: true, column: false },
    });

    expect(
      editor.getExtension(TableBehaviorExtension)?.splitCell({
        id: "table-0",
        targetCell: { row: 0, col: 0 },
      }),
    ).toBe(true);
    expect(tableHandlesState()).toMatchObject({
      edges: { row: false, column: false },
    });
  });

  it("hides the handles when the mouse leaves the table", () => {
    moveMouseOver(tableCell(0, 0));
    expect(tableHandlesState()?.kind).toBe("hover");

    moveMouseOver(queryElement('[data-id="paragraph-0"]'));

    expect(tableHandlesState()).toBeUndefined();
  });

  it("hides the handles while text is being selected with the mouse", () => {
    moveMouseOver(tableCell(0, 0));
    expect(tableHandlesState()?.kind).toBe("hover");

    const cell = tableCell(0, 0);
    dispatchMouseEvent("mousedown", cell);
    try {
      moveMouseOver(tableCell(0, 1));
      expect(tableHandlesState()).toBeUndefined();
    } finally {
      dispatchMouseEvent("mouseup", cell);
    }
  });

  it("keeps the handles on the same cell while a menu is active", () => {
    moveMouseOver(tableCell(1, 2));
    const handles = editor.getExtension(TableHandlesExtension)!;
    const menu = handles.openMenu("cell")!;
    expect(handles.pinEdgeResize("row")).toBeUndefined();

    moveMouseOver(tableCell(0, 0));
    handles.dismissHandles();

    expect(tableHandlesState()).toMatchObject({
      kind: "menu",
      activeMenu: "cell",
      cell: { row: 1, col: 2 },
    });

    handles.closeMenu(menu);
    expect(tableHandlesState()?.kind).toBe("hover");
    moveMouseOver(tableCell(0, 0));

    expect(tableHandlesState()).toMatchObject({
      kind: "hover",
      cell: { row: 0, col: 0 },
    });
  });

  it("resolves the moved cell for an existing opening and rejects an old opening after reopening", () => {
    moveMouseOver(tableCell(1, 2));
    const handles = editor.getExtension(TableHandlesExtension)!;
    const behavior = editor.getExtension(TableBehaviorExtension)!;
    const menu = handles.openMenu("row")!;

    expect(
      behavior.insertRow({ id: "table-0", rowIndex: 1, side: "before" }),
    ).toBe(true);
    expect(handles.getMenuTarget(menu)).toEqual({
      id: "table-0",
      axis: "row",
      targetCell: { row: 2, col: 2 },
    });

    expect(handles.closeMenu(menu)).toBe(true);
    const nextMenu = handles.openMenu("row")!;
    expect(handles.closeMenu(menu)).toBe(false);
    expect(handles.getMenuTarget(menu)).toBeUndefined();
    expect(handles.getMenuTarget(nextMenu)?.targetCell).toEqual({
      row: 2,
      col: 2,
    });
  });

  it("tracks the table by ID without reading the full block", () => {
    const handles = editor.getExtension(TableHandlesExtension)!;
    const getBlock = vi.spyOn(editor, "getBlock");
    try {
      moveMouseOver(tableCell(0, 0));
      moveMouseOver(tableCell(0, 1));
      const menu = handles.openMenu("row")!;
      editor.insertBlocks([{ type: "paragraph" }], "table-0", "before");
      expect(tableHandlesState()).toMatchObject({
        kind: "menu",
        blockId: "table-0",
      });
      expect(getBlock).not.toHaveBeenCalled();
      handles.closeMenu(menu);
    } finally {
      getBlock.mockRestore();
    }

    moveMouseOver(queryElement('[data-id="rich-grid"] td'));
    expect(tableHandlesState()).toMatchObject({
      kind: "hover",
      blockId: "rich-grid",
    });
  });

  it("restores hover on resize abort and clears it when the table is removed", () => {
    moveMouseOver(tableCell(1, 2));
    const handles = editor.getExtension(TableHandlesExtension)!;
    const resize = handles.pinEdgeResize("row")!;
    expect(handles.openMenu("cell")).toBeUndefined();
    expect(handles.pinEdgeResize("column")).toBeUndefined();
    expect(handles.getEdgeResize("row")).toBeUndefined();
    moveMouseOver(tableCell(0, 0));
    handles.dismissHandles();
    expect(tableHandlesState()).toEqual({
      kind: "resize",
      blockId: "table-0",
      axis: "row",
    });

    resize.release();
    expect(resize.signal.aborted).toBe(true);
    expect(tableHandlesState()).toMatchObject({
      kind: "hover",
      cell: { row: 1, col: 2 },
    });

    const nextResize = handles.pinEdgeResize("row")!;
    resize.release();
    expect(nextResize.signal.aborted).toBe(false);
    editor.removeBlocks(["table-0"]);
    expect(nextResize.signal.aborted).toBe(true);
    expect(tableHandlesState()).toBeUndefined();
  });

  it("does not show the handles when the editor is not editable", () => {
    editor.isEditable = false;

    moveMouseOver(tableCell(0, 0));

    expect(tableHandlesState()).toBeUndefined();
  });

  // Regression test for https://github.com/TypeCellOS/BlockNote/issues/2964.
  // The hovered block used to be treated as a table as soon as the schema had
  // a table block in it, so a custom block rendering a `<table>` ended up on
  // the table path and crashed on its (absent) table content.
  it("ignores cells of a custom block that renders its own table", () => {
    moveMouseOver(queryElement('[data-id="fake-table-0"] .fake-table td'));

    expect(tableHandlesState()).toBeUndefined();
  });

  it("hides the handles when moving from a table onto a custom block's table", () => {
    moveMouseOver(tableCell(0, 0));
    expect(tableHandlesState()?.kind).toBe("hover");

    moveMouseOver(queryElement('[data-id="fake-table-0"] .fake-table td'));

    expect(tableHandlesState()).toBeUndefined();
  });

  // The other half of #2964: the hovered cell belongs to a nested editor, so
  // its block ID cannot be resolved in the outer editor's document. That used
  // to throw `Block with ID <id> not found` on every mouse move.
  it("ignores table cells belonging to a nested editor", () => {
    moveMouseOver(queryElement(".nested-editor td"));

    expect(tableHandlesState()).toBeUndefined();
  });

  it("hides the handles when moving from a table onto a nested editor's table", () => {
    moveMouseOver(tableCell(0, 0));
    expect(tableHandlesState()?.kind).toBe("hover");

    moveMouseOver(queryElement(".nested-editor td"));

    expect(tableHandlesState()).toBeUndefined();
  });

  it("clears the anchor on unmount and handles hover again on remount", () => {
    const handles = editor.getExtension(TableHandlesExtension)!;
    moveMouseOver(tableCell(0, 0));
    expect(handles.store.state).toMatchObject({ cell: { row: 0, col: 0 } });

    editor.unmount();

    expect(handles.store.state).toBeUndefined();

    editor.mount(mountPoint);
    moveMouseOver(tableCell(1, 0));

    expect(handles.store.state).toMatchObject({ cell: { row: 1, col: 0 } });
  });
});
