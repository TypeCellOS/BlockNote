import { useComponentsContext } from "../../../../editor/ComponentsContext.js";
import { useBlockNoteEditor } from "../../../../hooks/useBlockNoteEditor.js";
import { useEditorState } from "../../../../hooks/useEditorState.js";
import { useDictionary } from "../../../../i18n/dictionary.js";
import { useTableMenuTarget } from "../../hooks/useTableMenuTarget.js";

export function SplitButton() {
  const Components = useComponentsContext()!;
  const dict = useDictionary();
  const editor = useBlockNoteEditor();
  const { behavior, target, getCurrentTarget } = useTableMenuTarget("cell");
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
        const current = getCurrentTarget();
        if (current && editor.settings.tables.splitCells) {
          behavior?.splitCell(current);
        }
      }}
    >
      {dict.table_handle.split_cell_menuitem}
    </Components.Generic.Menu.Item>
  );
}
