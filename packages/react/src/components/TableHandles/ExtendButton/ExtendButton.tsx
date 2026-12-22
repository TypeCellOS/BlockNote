import { mergeCSSClasses } from "@blocknote/core";
import { TableHandlesExtension } from "@blocknote/core/extensions";
import type { ReactNode } from "react";
import { RiAddFill } from "react-icons/ri";
import { useComponentsContext } from "../../../editor/ComponentsContext.js";
import { useBlockNoteEditor } from "../../../hooks/useBlockNoteEditor.js";
import { useExtensionState } from "../../../hooks/useExtension.js";
import type { ExtendButtonProps } from "./ExtendButtonProps.js";
import { useEdgeResize } from "./useEdgeResize.js";

export function ExtendButton(
  props: ExtendButtonProps & { children?: ReactNode },
) {
  const Components = useComponentsContext()!;
  const editor = useBlockNoteEditor();
  const state = useExtensionState(TableHandlesExtension);
  const resize = useEdgeResize(props);

  if (!state || !editor.isEditable) {
    return null;
  }

  return (
    <Components.TableHandle.ExtendButton
      className={mergeCSSClasses(
        "bn-extend-button",
        resize.axis === "column"
          ? "bn-extend-button-add-remove-columns"
          : "bn-extend-button-add-remove-rows",
        props.resizing ? "bn-extend-button-editing" : "",
      )}
      onClick={resize.onClick}
      onMouseDown={resize.onMouseDown}
    >
      {props.children || <RiAddFill size={18} data-test={"extendButton"} />}
    </Components.TableHandle.ExtendButton>
  );
}
