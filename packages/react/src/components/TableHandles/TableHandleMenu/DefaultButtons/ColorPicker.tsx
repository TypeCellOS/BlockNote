import type { ReactNode } from "react";

import { useTableMenuTarget } from "../../hooks/useTableMenuTarget.js";
import { TableColorMenu } from "../../TableColorMenu.js";
import type { TableHandleMenuProps } from "../TableHandleMenuProps.js";

export function ColorPickerButton(
  props: TableHandleMenuProps & { children?: ReactNode },
) {
  const { behavior, target, getCurrentTarget } = useTableMenuTarget(
    props.orientation,
  );

  if (!behavior || !target) {
    return null;
  }

  const { textColor, backgroundColor } = behavior.getHandleColors(target) ?? {};
  if (textColor === undefined && backgroundColor === undefined) {
    return null;
  }

  function setColor(attribute: "textColor" | "backgroundColor", color: string) {
    const current = getCurrentTarget();
    if (current) {
      behavior?.setHandleColor({ ...current, attribute, color });
    }
  }

  return (
    <TableColorMenu
      text={
        textColor === undefined
          ? undefined
          : {
              color: textColor,
              setColor: (color) => setColor("textColor", color),
            }
      }
      background={
        backgroundColor === undefined
          ? undefined
          : {
              color: backgroundColor,
              setColor: (color) => setColor("backgroundColor", color),
            }
      }
    >
      {props.children}
    </TableColorMenu>
  );
}
