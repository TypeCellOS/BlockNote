import { mergeCSSClasses } from "@blocknote/core";
import {
  TableBehaviorExtension,
  TableHandlesExtension,
  TableReorderExtension,
} from "@blocknote/core/extensions";
import { ReactNode } from "react";

import { MdDragIndicator } from "react-icons/md";
import { useComponentsContext } from "../../editor/ComponentsContext.js";
import { usePortalElement } from "../../editor/PortalElementOverride.js";
import { useBlockNoteEditor } from "../../hooks/useBlockNoteEditor.js";
import { useExtension, useExtensionState } from "../../hooks/useExtension.js";
import { useTableMenu } from "./hooks/useTableMenu.js";
import { useTableReorderState } from "./hooks/useTableReorderState.js";
import { TableHandleMenu } from "./TableHandleMenu/TableHandleMenu.js";
import { TableHandleProps } from "./TableHandleProps.js";

/**
 * By default, the TableHandle component will render with the default icon.
 * However, you can override the icon to render by passing children.
 */
export const TableHandle = (
  props: TableHandleProps & {
    children?: ReactNode;
  },
) => {
  const editor = useBlockNoteEditor<any, any, any>();
  const Components = useComponentsContext()!;
  const portalElement = usePortalElement();

  const Component = props.tableHandleMenu || TableHandleMenu;

  const tableHandles = useExtension(TableHandlesExtension);
  const reorder = editor.getExtension(TableReorderExtension);
  const state = useExtensionState(TableHandlesExtension);
  const drag = useTableReorderState();
  const isDragging = drag?.axis === props.orientation;
  const onOpenChange = useTableMenu(props.orientation);

  if ((!state || state.kind === "resize" || !state.cell) && !isDragging) {
    return null;
  }

  const source = state?.kind === "hover" &&
    state.cell && {
      id: state.blockId,
      axis: props.orientation,
      source: state.cell,
    };
  const isDraggable =
    isDragging ||
    (editor.isEditable &&
      !!reorder &&
      !!source &&
      editor.getExtension(TableBehaviorExtension)?.canReorderHandle(source) ===
        true);

  return (
    <Components.Generic.Menu.Root
      onOpenChange={onOpenChange}
      position={"right"}
      portalElement={portalElement}
    >
      <Components.Generic.Menu.Trigger>
        <Components.TableHandle.Root
          className={mergeCSSClasses(
            "bn-table-handle",
            isDragging ? "bn-table-handle-dragging" : "",
            !isDraggable ? "bn-table-handle-not-draggable" : "",
          )}
          draggable={isDraggable}
          onDragStart={(e) => {
            const current = tableHandles.store.state;
            if (
              !e.dataTransfer ||
              !source ||
              current?.kind !== "hover" ||
              current.blockId !== source.id ||
              current.cell?.row !== source.source.row ||
              current.cell.col !== source.source.col ||
              !reorder?.startDrag(source, e)
            ) {
              e.preventDefault();
            }
          }}
          style={
            props.orientation === "column"
              ? { transform: "rotate(0.25turn)" }
              : undefined
          }
        >
          {props.children || (
            <MdDragIndicator size={24} data-test={"tableHandle"} />
          )}
        </Components.TableHandle.Root>
      </Components.Generic.Menu.Trigger>
      <Component orientation={props.orientation} />
    </Components.Generic.Menu.Root>
  );
};
