import { ReactNode } from "react";

import { useComponentsContext } from "../../../editor/ComponentsContext.js";
import { AddButton } from "./DefaultButtons/AddButton.js";
import { DeleteButton } from "./DefaultButtons/DeleteButton.js";
import { ColorPickerButton } from "./DefaultButtons/ColorPicker.js";
import { TableHeaderButton } from "./DefaultButtons/TableHeaderButton.js";
import { TableHandleMenuProps } from "./TableHandleMenuProps.js";

export const TableHandleMenu = (
  props: TableHandleMenuProps & { children?: ReactNode },
) => {
  const Components = useComponentsContext()!;

  return (
    <Components.Generic.Menu.Dropdown className={"bn-table-handle-menu"}>
      {props.children || (
        <>
          <DeleteButton orientation={props.orientation} />
          {props.orientation === "row" ? (
            <>
              <AddButton orientation="row" side="above" />
              <AddButton orientation="row" side="below" />
            </>
          ) : (
            <>
              <AddButton orientation="column" side="left" />
              <AddButton orientation="column" side="right" />
            </>
          )}
          <TableHeaderButton orientation={props.orientation} />
          <ColorPickerButton orientation={props.orientation} />
        </>
      )}
    </Components.Generic.Menu.Dropdown>
  );
};
