import { callOrReturn, Extension, getExtensionField } from "@tiptap/core";
import { type EditorState, TextSelection } from "prosemirror-state";
import {
  cellAround,
  columnResizing,
  findTable,
  goToNextCell,
  isInTable,
  moveCellForward,
  nextCell,
  selectionCell,
  tableEditing,
} from "prosemirror-tables";
import { repairBlockTableCellBodiesPlugin } from "./repairBlockTableCellBodies.js";

const RESIZE_MIN_WIDTH = 35;
export const EMPTY_CELL_WIDTH = 120;
export const EMPTY_CELL_HEIGHT = 31;

function isInSimpleTable(state: EditorState) {
  return (
    isInTable(state) &&
    findTable(state.selection.$head)?.node.type.name === "table"
  );
}

export const TableExtension = Extension.create({
  name: "BlockNoteTableExtension",

  addProseMirrorPlugins() {
    const schema = this.editor.schema;
    return [
      columnResizing({
        cellMinWidth: RESIZE_MIN_WIDTH,
        defaultCellMinWidth: EMPTY_CELL_WIDTH,
        // We set this to null as we implement our own node view in the table
        // block content. This node view is the same as what's used by default,
        // but is wrapped in a `blockContent` HTML element.
        View: null,
      }),
      tableEditing(),
      ...(schema.nodes.tableParagraph && schema.nodes.blockTableCellContent
        ? [repairBlockTableCellBodiesPlugin]
        : []),
    ];
  },

  addKeyboardShortcuts() {
    return {
      "Shift-ArrowDown": () => {
        const { state, view } = this.editor;
        const { selection } = state;
        if (!(selection instanceof TextSelection) || selection.empty) {
          return false;
        }

        const { $anchor, $head } = selection;
        const $cell = cellAround($head);
        // Finish selecting the last visual line before tableEditing switches
        // to a rectangular cell selection.
        if (
          !$cell ||
          !$anchor.sameParent($head) ||
          $anchor.pos >= $head.pos ||
          $head.parent.type.name !== "tableParagraph" ||
          $head.indexAfter($cell.depth + 1) !== $cell.nodeAfter?.childCount ||
          $head.parentOffset === $head.parent.content.size ||
          !nextCell($cell, "vert", 1) ||
          !view.endOfTextblock("down")
        ) {
          return false;
        }

        view.dispatch(
          state.tr
            .setSelection(
              TextSelection.create(state.doc, $anchor.pos, $head.end()),
            )
            .scrollIntoView(),
        );
        return true;
      },
      // Moves the selection to the cell below.
      Enter: () => {
        if (!isInSimpleTable(this.editor.state)) {
          return false;
        }

        return this.editor.commands.command(({ state, dispatch }) => {
          const $cell = selectionCell(state);
          const $nextCell = $cell ? nextCell($cell, "vert", 1) : null;

          if ($nextCell && dispatch) {
            dispatch(
              state.tr
                .setSelection(
                  TextSelection.between($nextCell, moveCellForward($nextCell)),
                )
                .scrollIntoView(),
            );
          }

          return true;
        });
      },
      // Ensures that backspace won't delete the table if the text cursor is at
      // the start of a cell and the selection is empty.
      Backspace: () => {
        const selection = this.editor.state.selection;
        const selectionIsEmpty = selection.empty;
        const selectionIsAtStartOfNode = selection.$head.parentOffset === 0;
        const selectionIsInTableParagraphNode =
          selection.$head.node().type.name === "tableParagraph";

        return (
          selectionIsEmpty &&
          selectionIsAtStartOfNode &&
          selectionIsInTableParagraphNode &&
          isInSimpleTable(this.editor.state)
        );
      },
      // Enables navigating cells using the tab key.
      Tab: () => {
        return this.editor.commands.command(({ state, dispatch, view }) => {
          if (!isInSimpleTable(state)) {
            return false;
          }

          goToNextCell(1)(state, dispatch, view);

          // Always return true to avoid accidental indents.
          return true;
        });
      },
      "Shift-Tab": () => {
        return this.editor.commands.command(({ state, dispatch, view }) => {
          if (!isInSimpleTable(state)) {
            return false;
          }

          // Always return true to avoid accidental un-indents.
          goToNextCell(-1)(state, dispatch, view);

          return true;
        });
      },
    };
  },

  extendNodeSchema(extension) {
    const context = {
      name: extension.name,
      options: extension.options,
      storage: extension.storage,
    };

    return {
      tableRole: callOrReturn(
        getExtensionField(extension, "tableRole", context),
      ),
    };
  },
});
