import { TableBehaviorExtension } from "@blocknote/core/extensions";
import { RiMergeCellsHorizontal, RiMergeCellsVertical } from "react-icons/ri";

import { useComponentsContext } from "../../../editor/ComponentsContext.js";
import { useBlockNoteEditor } from "../../../hooks/useBlockNoteEditor.js";
import { useEditorEditability } from "../../../hooks/useEditorEditability.js";
import { useEditorState } from "../../../hooks/useEditorState.js";
import { useDictionary } from "../../../i18n/dictionary.js";

export function TableCellMergeButton() {
  const dict = useDictionary();
  const Components = useComponentsContext()!;
  const editor = useBlockNoteEditor();
  const isEditable = useEditorEditability(editor);
  const behavior = editor.getExtension(TableBehaviorExtension);
  const mergeDirection = useEditorState({
    editor,
    selector: ({ editor }) =>
      isEditable && editor?.settings.tables.splitCells
        ? behavior?.getMergeDirection()
        : undefined,
  });

  if (mergeDirection === undefined) {
    return null;
  }

  return (
    <Components.FormattingToolbar.Button
      className={"bn-toolbar-button"}
      label={dict.formatting_toolbar.table_cell_merge.tooltip}
      mainTooltip={dict.formatting_toolbar.table_cell_merge.tooltip}
      icon={
        mergeDirection === "horizontal" ? (
          <RiMergeCellsHorizontal />
        ) : (
          <RiMergeCellsVertical />
        )
      }
      onClick={() => {
        if (editor.isEditable && editor.settings.tables.splitCells) {
          behavior?.mergeCells();
        }
      }}
    />
  );
}
