import { useComponentsContext } from "../../../../editor/ComponentsContext.js";
import { useDictionary } from "../../../../i18n/dictionary.js";
import { useTableMenuTarget } from "../../hooks/useTableMenuTarget.js";

export const DeleteButton = (props: { orientation: "row" | "column" }) => {
  const Components = useComponentsContext()!;
  const dict = useDictionary();

  const action = useTableMenuTarget(props.orientation);
  if (!action.behavior || !action.target) {
    return null;
  }

  return (
    <Components.Generic.Menu.Item
      onClick={() => {
        const target = action.getCurrentTarget();
        if (target) {
          action.behavior?.deleteAtHandle(target);
        }
      }}
    >
      {props.orientation === "row"
        ? dict.table_handle.delete_row_menuitem
        : dict.table_handle.delete_column_menuitem}
    </Components.Generic.Menu.Item>
  );
};
