import {
  TableBehaviorExtension,
  TableHandlesExtension,
} from "@blocknote/core/extensions";

import { useComponentsContext } from "../../../../editor/ComponentsContext.js";
import { useBlockNoteEditor } from "../../../../hooks/useBlockNoteEditor.js";
import { useEditorState } from "../../../../hooks/useEditorState.js";
import { useExtensionState } from "../../../../hooks/useExtension.js";
import { useDictionary } from "../../../../i18n/dictionary.js";

export function SplitButton() {
  const Components = useComponentsContext()!;
  const dict = useDictionary();
  const editor = useBlockNoteEditor();
  const behavior = editor.getExtension(TableBehaviorExtension);
  const state = useExtensionState(TableHandlesExtension, { editor });

  const target =
    state?.show && state.rowIndex !== undefined && state.colIndex !== undefined
      ? {
          id: state.blockId,
          targetCell: { row: state.rowIndex, col: state.colIndex },
        }
      : undefined;
  const canSplit = useEditorState({
    editor,
    selector: ({ editor }) =>
      editor?.isEditable &&
      editor.settings.tables.splitCells &&
      !!target &&
      behavior?.canSplitCell(target),
  });
  if (!canSplit || !target) {
    return null;
  }

  return (
    <Components.Generic.Menu.Item
      onClick={() => {
        if (editor.isEditable && editor.settings.tables.splitCells) {
          behavior?.splitCell(target);
        }
      }}
    >
      {dict.table_handle.split_cell_menuitem}
    </Components.Generic.Menu.Item>
  );
}
