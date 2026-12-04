import type { ComponentProps, PropsWithChildren } from "react";

import { useComponentsContext } from "../../editor/ComponentsContext.js";
import { usePortalElement } from "../../editor/PortalElementOverride.js";
import { useEditorDirection } from "../../hooks/useEditorDirection.js";
import { useDictionary } from "../../i18n/dictionary.js";
import { ColorPicker } from "../ColorPicker/ColorPicker.js";

export function TableColorMenu({
  children,
  text,
  background,
}: PropsWithChildren<
  Pick<ComponentProps<typeof ColorPicker>, "text" | "background">
>) {
  const Components = useComponentsContext()!;
  const portalElement = usePortalElement();
  const direction = useEditorDirection();
  const dict = useDictionary();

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
          {children || dict.drag_handle.colors_menuitem}
        </Components.Generic.Menu.Item>
      </Components.Generic.Menu.Trigger>
      <Components.Generic.Menu.Dropdown
        sub={true}
        className="bn-menu-dropdown bn-color-picker-dropdown"
      >
        <ColorPicker iconSize={18} text={text} background={background} />
      </Components.Generic.Menu.Dropdown>
    </Components.Generic.Menu.Root>
  );
}
