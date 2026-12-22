import type { EditorView } from "prosemirror-view";
import {
  getAxisExtent,
  getCellOffset,
  getCellSpan,
  getGrid,
  type Axis,
  type RelativeCellIndices,
  resolveGrid,
} from "../../blocks/Table/grid.js";
import { TableBehaviorExtension } from "../../blocks/Table/TableBehaviorExtension.js";
import {
  createExtension,
  createStore,
} from "../../editor/BlockNoteExtension.js";
import { isDOMElement } from "../../util/browser.js";
import { getBlockFromElement } from "../blockDOM.js";
import { getTableDOM } from "./tableDOM.js";
import { TableReorderExtension } from "./TableReorder.js";

type HandleMenu = Axis | "cell";
type TableHover = {
  readonly kind: "hover";
  readonly blockId: string;
  readonly cell?: Readonly<RelativeCellIndices>;
  readonly edges: Readonly<Record<Axis, boolean>>;
};

export type TableHandlesState =
  | TableHover
  | {
      readonly kind: "menu";
      readonly blockId: string;
      readonly cell: Readonly<RelativeCellIndices>;
      readonly activeMenu: HandleMenu;
      readonly session: symbol;
    }
  | {
      readonly kind: "resize";
      readonly blockId: string;
      readonly axis: Axis;
    };

type MountedTable = NonNullable<ReturnType<typeof getTableDOM>>;

function getHoveredTable(view: EditorView, element: Element) {
  if (element.closest(".bn-editor") !== view.dom) {
    return;
  }
  const target = element.closest<HTMLTableCellElement | HTMLDivElement>(
    "td, th, .tableWrapper",
  );
  const cell = target && "cellIndex" in target ? target : undefined;
  const wrapper = target?.closest(".tableWrapper");
  const block = wrapper && getBlockFromElement(wrapper, view);
  const owned = block && getTableDOM(view, block.id);
  if (
    !block ||
    !owned ||
    wrapper !== owned.wrapper ||
    (cell && cell.parentElement?.parentElement !== owned.body)
  ) {
    return;
  }
  return { blockId: block.id, owned, cell };
}

function getEdgeHover(body: HTMLTableSectionElement, event: MouseEvent) {
  const bounds = body.getBoundingClientRect();
  const rtl = getComputedStyle(body).direction === "rtl";
  const bottom = Math.floor(bounds.bottom);
  const inlineEnd = Math.floor(rtl ? bounds.left : bounds.right);
  return {
    row: event.clientY >= bottom && event.clientY < bottom + 20,
    column: rtl
      ? event.clientX <= inlineEnd && event.clientX > inlineEnd - 20
      : event.clientX >= inlineEnd && event.clientX < inlineEnd + 20,
    outsideTable:
      event.clientY > bottom ||
      (rtl ? event.clientX < inlineEnd : event.clientX > inlineEnd),
  };
}

export const TableHandlesExtension = createExtension(({ editor }) => {
  const store = createStore<TableHandlesState | undefined>(undefined);
  let resizePin:
    | { controller: AbortController; body: HTMLTableSectionElement }
    | undefined;
  // Pointer presses can start outside a table, even when no handles are shown.
  let pointer: "up" | "pressed" | "selecting" = "up";

  function canUseHover() {
    return (
      editor.isEditable &&
      (!store.state || store.state.kind === "hover") &&
      !editor.getExtension(TableReorderExtension)?.store.state
    );
  }

  function hideHandles() {
    const pin = resizePin;
    resizePin = undefined;
    if (store.state) {
      store.setState(undefined);
    }
    pin?.controller.abort();
  }

  function getCellEdges(table: MountedTable, cell: RelativeCellIndices) {
    return editor.transact((tr) => {
      const node = tr.doc.nodeAt(table.pos);
      const grid = node && getGrid(node, table.pos + 1);
      const span = grid && getCellSpan(tr.doc, grid, cell);
      return {
        row: !!grid && !!span && span.bottom === grid.map.height,
        column: !!grid && !!span && span.right === grid.map.width,
      };
    });
  }

  function refreshHover(state: TableHover, table: MountedTable) {
    let cell = state.cell;
    if (!cell) {
      return state;
    }
    if (table.type === "table") {
      const row = Math.min(cell.row, table.body.rows.length - 1);
      const cells = table.body.rows[row]?.cells;
      if (cells?.length) {
        cell = { row, col: Math.min(cell.col, cells.length - 1) };
      }
    }
    if (!table.body.rows[cell.row]?.cells[cell.col]) {
      return undefined;
    }
    return { ...state, cell, edges: getCellEdges(table, cell) };
  }

  function mouseMoveHandler(event: MouseEvent) {
    if (!canUseHover() || pointer === "selecting") {
      return;
    }

    // The window's mouseup listener can also call this from outside the editor.
    if (
      !isDOMElement(event.target) ||
      !editor.prosemirrorView.dom.contains(event.target)
    ) {
      return;
    }

    const hover = getHoveredTable(editor.prosemirrorView, event.target);
    const startsSelection = pointer === "pressed" && !!hover?.cell;
    if (!hover || startsSelection) {
      if (startsSelection) {
        pointer = "selecting";
      }
      hideHandles();
      return;
    }

    // These are physical cell indices. The grid resolves their logical spans.
    const rowIndex = hover.cell?.closest("tr")?.sectionRowIndex;
    const colIndex = hover.cell?.cellIndex;
    const previous = store.state?.kind === "hover" ? store.state : undefined;
    const sameTable = previous?.blockId === hover.blockId;

    let nextCell: TableHover["cell"];
    let edges: TableHover["edges"];
    if (rowIndex === undefined || colIndex === undefined) {
      const edge = getEdgeHover(hover.owned.body, event);
      nextCell = sameTable && !edge.outsideTable ? previous?.cell : undefined;
      edges = { row: edge.row, column: edge.column };
    } else {
      nextCell = { row: rowIndex, col: colIndex };
      edges = getCellEdges(hover.owned, nextCell);
    }

    if (
      !sameTable ||
      previous?.cell?.row !== nextCell?.row ||
      previous?.cell?.col !== nextCell?.col ||
      previous?.edges.row !== edges.row ||
      previous?.edges.column !== edges.column
    ) {
      store.setState({
        kind: "hover",
        blockId: hover.blockId,
        cell: nextCell,
        edges,
      });
    }
  }

  function getHoveredEdge(axis: Axis) {
    const state = store.state;
    if (state?.kind === "hover" && state.edges[axis] && canUseHover()) {
      const table = getTableDOM(editor.prosemirrorView, state.blockId);
      if (table) {
        return { state, table };
      }
    }
    return undefined;
  }

  return {
    key: "tableHandles",
    store,
    /** Captures the edge under the pointer for click or keyboard activation. */
    getEdgeResize(axis: Axis) {
      const target = getHoveredEdge(axis);
      const behavior = editor.getExtension(TableBehaviorExtension);
      if (!target || !behavior) {
        return;
      }
      return (delta: number) =>
        canUseHover() &&
        getTableDOM(editor.prosemirrorView, target.state.blockId)?.body ===
          target.table.body &&
        behavior.resizeTableEdge(target.state.blockId, axis, delta);
    },
    /** Pins the edge while the UI owns the resize gesture. */
    pinEdgeResize(axis: Axis) {
      const target = getHoveredEdge(axis);
      if (!target) {
        return;
      }
      const controller = new AbortController();
      const blockId = target.state.blockId;
      resizePin = { controller, body: target.table.body };
      store.setState({ kind: "resize", blockId, axis });
      return {
        blockId,
        signal: controller.signal,
        getExtent() {
          return editor.transact(({ doc }) => {
            const grid = resolveGrid(doc, blockId);
            return grid && getAxisExtent(grid.map, axis);
          });
        },
        release(this: void) {
          if (resizePin?.controller !== controller) {
            return;
          }
          resizePin = undefined;
          const table = getTableDOM(editor.prosemirrorView, blockId);
          if (table?.body === target.table.body) {
            const hover = refreshHover(target.state, table);
            // Growing the table can leave the original cell away from its edge.
            store.setState(
              hover?.edges[axis]
                ? hover
                : {
                    kind: "hover",
                    blockId,
                    edges: { row: axis === "row", column: axis === "column" },
                  },
            );
          } else {
            store.setState(undefined);
          }
          controller.abort();
        },
      };
    },
    getTableDirection(id: string) {
      const table = getTableDOM(editor.prosemirrorView, id);
      if (table) {
        return getComputedStyle(table.body).direction === "rtl" ? "rtl" : "ltr";
      }
      return undefined;
    },
    mount({ dom, signal }) {
      dom.addEventListener("mousemove", mouseMoveHandler, { signal });
      dom.addEventListener(
        "mousedown",
        () => {
          pointer = "pressed";
        },
        { signal },
      );
      dom.ownerDocument.defaultView?.addEventListener(
        "mouseup",
        (event) => {
          pointer = "up";
          mouseMoveHandler(event);
        },
        {
          signal,
        },
      );
      dom.ownerDocument.defaultView?.addEventListener(
        "blur",
        () => {
          pointer = "up";
        },
        { signal },
      );

      const unsubscribeEditable = editor.onEditableChange((editable) => {
        if (!editable) {
          pointer = "up";
          hideHandles();
        }
      });
      const unsubscribeChange = editor.onChange((_editor, change) => {
        const state = store.state;
        if (!state) {
          return;
        }

        const owned = getTableDOM(editor.prosemirrorView, state.blockId);
        if (!owned) {
          hideHandles();
          return;
        }

        if (state.kind === "resize") {
          if (owned.body !== resizePin?.body) {
            hideHandles();
          }
          return;
        }

        if (state.kind === "menu") {
          // An earlier change listener can dispatch a nested edit. Never map a
          // stale transaction into a newer document and retarget the menu.
          const last = change.appendedTransactions.at(-1) ?? change.tr;
          if (last.doc !== editor.prosemirrorView.state.doc) {
            hideHandles();
            return;
          }
          const previousGrid = resolveGrid(change.tr.before, state.blockId);
          const offset =
            previousGrid &&
            getCellOffset(change.tr.before, previousGrid, state.cell);
          if (!previousGrid || offset === undefined) {
            hideHandles();
            return;
          }
          // Map just inside the cell, staying before any newly prepended content.
          let cellStart = previousGrid.tableStart + offset + 1;
          for (const tr of [change.tr, ...change.appendedTransactions]) {
            const mapped = tr.mapping.mapResult(cellStart, -1);
            if (mapped.deletedAcross) {
              hideHandles();
              return;
            }
            cellStart = mapped.pos;
          }
          const indices = editor.transact((tr) => {
            const $cell = tr.doc.resolve(cellStart);
            if (
              $cell.depth >= 3 &&
              $cell.start(-2) === owned.pos + 1 &&
              $cell.start() === cellStart
            ) {
              return { row: $cell.index(-2), col: $cell.index(-1) };
            }
            return undefined;
          });
          if (!indices) {
            hideHandles();
            return;
          }
          store.setState({ ...state, cell: indices });
          return;
        }

        store.setState(refreshHover(state, owned));
      });

      return () => {
        unsubscribeEditable();
        unsubscribeChange();
        pointer = "up";
        hideHandles();
      };
    },

    /** Keeps the handles attached to their current cell while a menu is open. */
    openMenu(menu: HandleMenu): symbol | undefined {
      const state = store.state;
      if (state?.kind !== "hover" || !state.cell || !canUseHover()) {
        return;
      }
      const table = getTableDOM(editor.prosemirrorView, state.blockId);
      if (!table?.body.rows[state.cell.row]?.cells[state.cell.col]) {
        return;
      }
      const session = Symbol(menu);
      store.setState({
        kind: "menu",
        blockId: state.blockId,
        cell: state.cell,
        activeMenu: menu,
        session,
      });
      return session;
    },

    closeMenu(session: symbol) {
      const state = store.state;
      if (state?.kind !== "menu" || state.session !== session) {
        return false;
      }
      const table = getTableDOM(editor.prosemirrorView, state.blockId);
      store.setState(
        table && {
          kind: "hover",
          blockId: state.blockId,
          cell: state.cell,
          edges: getCellEdges(table, state.cell),
        },
      );
      return true;
    },

    /** Resolves the latest coordinates for this opening, even after edits. */
    getMenuTarget(session: symbol) {
      const current = store.state;
      if (
        editor.isEditable &&
        current?.kind === "menu" &&
        current.session === session
      ) {
        return {
          id: current.blockId,
          axis: current.activeMenu,
          targetCell: current.cell,
        };
      }
      return undefined;
    },

    /** Dismisses handles on scroll when the user isn't interacting with them. */
    dismissHandles() {
      if (canUseHover()) {
        hideHandles();
      }
    },
  } as const;
});
