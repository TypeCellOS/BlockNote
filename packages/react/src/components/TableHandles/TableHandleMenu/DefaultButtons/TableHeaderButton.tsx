import { useComponentsContext } from "../../../../editor/ComponentsContext.js";
import { useDictionary } from "../../../../i18n/dictionary.js";
import { useTableMenuTarget } from "../../hooks/useTableMenuTarget.js";
import type { TableHandleMenuProps } from "../TableHandleMenuProps.js";

export function TableHeaderButton({ orientation: axis }: TableHandleMenuProps) {
  const Components = useComponentsContext()!;
  const dict = useDictionary();
  const { behavior, target, getCurrentTarget } = useTableMenuTarget(axis);

  if (!behavior || !target) {
    return null;
  }

  const enabled = behavior.getHeaderAtHandle(target);
  if (enabled === undefined) {
    return null;
  }

  return (
    <Components.Generic.Menu.Item
      className={"bn-menu-item"}
      checked={enabled}
      onClick={() => {
        const currentTarget = getCurrentTarget();
        if (!currentTarget) {
          return;
        }
        const current = behavior.getHeaderAtHandle(currentTarget);
        if (current !== undefined) {
          behavior.setHeaderAtHandle({ ...currentTarget, enabled: !current });
        }
      }}
    >
      {axis === "row"
        ? dict.drag_handle.header_row_menuitem
        : dict.drag_handle.header_column_menuitem}
    </Components.Generic.Menu.Item>
  );
}
