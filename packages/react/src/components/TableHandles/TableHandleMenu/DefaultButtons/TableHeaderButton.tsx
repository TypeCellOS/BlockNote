import {
  TableBehaviorExtension,
  TableHandlesExtension,
} from "@blocknote/core/extensions";

import { useComponentsContext } from "../../../../editor/ComponentsContext.js";
import { useBlockNoteEditor } from "../../../../hooks/useBlockNoteEditor.js";
import { useExtensionState } from "../../../../hooks/useExtension.js";
import { useDictionary } from "../../../../i18n/dictionary.js";
import type { TableHandleMenuProps } from "../TableHandleMenuProps.js";

export function TableHeaderButton({ orientation: axis }: TableHandleMenuProps) {
  const Components = useComponentsContext()!;
  const dict = useDictionary();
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
    axis,
    targetCell: { row: state.rowIndex, col: state.colIndex },
  };
  const enabled = behavior.getHeaderAtHandle(target);
  if (enabled === undefined) {
    return null;
  }

  return (
    <Components.Generic.Menu.Item
      className={"bn-menu-item"}
      checked={enabled}
      onClick={() => {
        const current = behavior.getHeaderAtHandle(target);
        if (current !== undefined) {
          behavior.setHeaderAtHandle({ ...target, enabled: !current });
        }
      }}
    >
      {axis === "row"
        ? dict.drag_handle.header_row_menuitem
        : dict.drag_handle.header_column_menuitem}
    </Components.Generic.Menu.Item>
  );
}
