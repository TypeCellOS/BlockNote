import {
  TableBehaviorExtension,
  TableHandlesExtension,
} from "@blocknote/core/extensions";
import type { ReactNode } from "react";

import { useBlockNoteEditor } from "../../../../hooks/useBlockNoteEditor.js";
import { useExtensionState } from "../../../../hooks/useExtension.js";
import { TableColorMenu } from "../../TableColorMenu.js";
import type { TableHandleMenuProps } from "../TableHandleMenuProps.js";

export function ColorPickerButton(
  props: TableHandleMenuProps & { children?: ReactNode },
) {
  const editor = useBlockNoteEditor();
  const behavior = editor.getExtension(TableBehaviorExtension);
  const state = useExtensionState(TableHandlesExtension);

  if (
    !behavior ||
    !state?.show ||
    state.rowIndex === undefined ||
    state.colIndex === undefined
  ) {
    return null;
  }

  const target = {
    id: state.blockId,
    axis: props.orientation,
    targetCell: { row: state.rowIndex, col: state.colIndex },
  };
  const { textColor, backgroundColor } = behavior.getHandleColors(target) ?? {};
  if (textColor === undefined && backgroundColor === undefined) {
    return null;
  }

  return (
    <TableColorMenu
      text={
        textColor === undefined
          ? undefined
          : {
              color: textColor,
              setColor: (color) =>
                behavior.setHandleColor({
                  ...target,
                  attribute: "textColor",
                  color,
                }),
            }
      }
      background={
        backgroundColor === undefined
          ? undefined
          : {
              color: backgroundColor,
              setColor: (color) =>
                behavior.setHandleColor({
                  ...target,
                  attribute: "backgroundColor",
                  color,
                }),
            }
      }
    >
      {props.children}
    </TableColorMenu>
  );
}
