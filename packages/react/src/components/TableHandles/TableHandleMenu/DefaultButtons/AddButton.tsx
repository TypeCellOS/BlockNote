import { useComponentsContext } from "../../../../editor/ComponentsContext.js";
import { useDictionary } from "../../../../i18n/dictionary.js";
import { useTableMenuTarget } from "../../hooks/useTableMenuTarget.js";

export const AddButton = (
  props:
    | { orientation: "row"; side: "above" | "below" }
    | { orientation: "column"; side: "left" | "right" },
) => {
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
        if (!target) {
          return;
        }
        const direction = action.handles.getTableDirection(target.id);
        if (!direction) {
          return;
        }
        const before =
          props.orientation === "row"
            ? props.side === "above"
            : (props.side === "left") !== (direction === "rtl");
        action.behavior?.insertAtHandle({
          ...target,
          side: before ? "before" : "after",
        });
      }}
    >
      {dict.table_handle[`add_${props.side}_menuitem`]}
    </Components.Generic.Menu.Item>
  );
};
