import {
  TableBehaviorExtension,
  TableHandlesExtension,
} from "@blocknote/core/extensions";
import type { ReactNode } from "react";

import { useComponentsContext } from "../../../../editor/ComponentsContext.js";
import { usePortalElement } from "../../../../editor/PortalElementOverride.js";
import { useBlockNoteEditor } from "../../../../hooks/useBlockNoteEditor.js";
import { useEditorDirection } from "../../../../hooks/useEditorDirection.js";
import { useExtensionState } from "../../../../hooks/useExtension.js";
import { useDictionary } from "../../../../i18n/dictionary.js";
import { ColorPicker } from "../../../ColorPicker/ColorPicker.js";
import type { TableHandleMenuProps } from "../TableHandleMenuProps.js";

export function ColorPickerButton(
  props: TableHandleMenuProps & { children?: ReactNode },
) {
  const Components = useComponentsContext()!;
  const portalElement = usePortalElement();
  const direction = useEditorDirection();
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
    axis: props.orientation,
    targetCell: { row: state.rowIndex, col: state.colIndex },
  };
  const { textColor, backgroundColor } = behavior.getHandleColors(target) ?? {};
  if (textColor === undefined && backgroundColor === undefined) {
    return null;
  }

  return (
    <Components.Generic.Menu.Root
      position={direction === "rtl" ? "left" : "right"}
      sub={true}
      portalElement={portalElement}
    >
      <Components.Generic.Menu.Trigger sub={true}>
        <Components.Generic.Menu.Item
          className="bn-menu-item"
          subTrigger={true}
        >
          {props.children || dict.drag_handle.colors_menuitem}
        </Components.Generic.Menu.Item>
      </Components.Generic.Menu.Trigger>
      <Components.Generic.Menu.Dropdown
        sub={true}
        className="bn-menu-dropdown bn-color-picker-dropdown"
      >
        <ColorPicker
          iconSize={18}
          text={
            textColor === undefined
              ? undefined
              : {
                  color: textColor,
                  setColor: (color) => {
                    behavior.setHandleColor({
                      ...target,
                      attribute: "textColor",
                      color,
                    });
                  },
                }
          }
          background={
            backgroundColor === undefined
              ? undefined
              : {
                  color: backgroundColor,
                  setColor: (color) => {
                    behavior.setHandleColor({
                      ...target,
                      attribute: "backgroundColor",
                      color,
                    });
                  },
                }
          }
        />
      </Components.Generic.Menu.Dropdown>
    </Components.Generic.Menu.Root>
  );
}
