import type { ReactNode } from "react";

import { useBlockNoteEditor } from "../../../../hooks/useBlockNoteEditor.js";
import { useEditorState } from "../../../../hooks/useEditorState.js";
import { useTableMenuTarget } from "../../hooks/useTableMenuTarget.js";
import { TableColorMenu } from "../../TableColorMenu.js";

export function ColorPickerButton(props: { children?: ReactNode }) {
  const editor = useBlockNoteEditor();
  const { behavior, target, getCurrentTarget } = useTableMenuTarget("cell");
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
    const current = getCurrentTarget();
    if (current) {
      behavior?.setHandleColor({ ...current, attribute, color });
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
