import {
  TableBehaviorExtension,
  TableHandlesExtension,
} from "@blocknote/core/extensions";
import type { ReactNode } from "react";

import { useBlockNoteEditor } from "../../../../hooks/useBlockNoteEditor.js";
import { useEditorState } from "../../../../hooks/useEditorState.js";
import { useExtensionState } from "../../../../hooks/useExtension.js";
import { TableColorMenu } from "../../TableColorMenu.js";

export function ColorPickerButton(props: { children?: ReactNode }) {
  const editor = useBlockNoteEditor();
  const behavior = editor.getExtension(TableBehaviorExtension);
  const hoveredCell = useExtensionState(TableHandlesExtension, {
    selector: (state) =>
      state?.show &&
      state.rowIndex !== undefined &&
      state.colIndex !== undefined
        ? {
            id: state.blockId,
            row: state.rowIndex,
            col: state.colIndex,
          }
        : undefined,
  });
  const target = hoveredCell && {
    id: hoveredCell.id,
    axis: "cell" as const,
    targetCell: { row: hoveredCell.row, col: hoveredCell.col },
  };
  const colors = useEditorState({
    editor,
    selector: ({ editor }) =>
      editor?.isEditable && target
        ? behavior?.getHandleColors(target)
        : undefined,
  });
  const { textColor, backgroundColor } = colors ?? {};
  if (!target || (textColor === undefined && backgroundColor === undefined)) {
    return null;
  }

  const updateColor = (
    attribute: "textColor" | "backgroundColor",
    color: string,
  ) => {
    if (editor.isEditable) {
      behavior?.setHandleColor({ ...target, attribute, color });
    }
  };

  return (
    <TableColorMenu
      text={
        textColor === undefined
          ? undefined
          : {
              color: textColor,
              setColor: (color) => updateColor("textColor", color),
            }
      }
      background={
        backgroundColor === undefined
          ? undefined
          : {
              color: backgroundColor,
              setColor: (color) => updateColor("backgroundColor", color),
            }
      }
    >
      {props.children}
    </TableColorMenu>
  );
}
