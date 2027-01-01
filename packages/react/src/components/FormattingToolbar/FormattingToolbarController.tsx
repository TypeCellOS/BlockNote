import { isTouchDevice } from "@blocknote/core";
import { FC, useContext } from "react";

import { useBlockNoteEditor } from "../../hooks/useBlockNoteEditor.js";
import { useEditorEditability } from "../../hooks/useEditorEditability.js";
import { FloatingUIOptions } from "../Popovers/FloatingUIOptions.js";
import { DesktopFormattingToolbarController } from "./DesktopFormattingToolbarController.js";
import { FormattingToolbarInputContext } from "./FormattingToolbarInputContext.js";
import { FormattingToolbarProps } from "./FormattingToolbarProps.js";
import { MobileFormattingToolbarController } from "./MobileFormattingToolbarController.js";
import { useVirtualKeyboard } from "./useVirtualKeyboard.js";

export const FormattingToolbarController = (props: {
  formattingToolbar?: FC<FormattingToolbarProps>;
  floatingUIOptions?: FloatingUIOptions;
  /**
   * Override the DOM node this floating element portals into. Falls back to
   * the ambient portal element (the element wrapping the editor by default)
   * when omitted. On mobile, the default escapes to the editor's shadow root
   * or document body instead.
   */
  portalElement?: HTMLElement;
}) => {
  const input = useContext(FormattingToolbarInputContext);
  const keyboardOpen = useVirtualKeyboard();
  const editor = useBlockNoteEditor();
  const isEditable = useEditorEditability(editor);

  if (!isEditable) {
    return null;
  }

  // Checks both if the device is touch-capable and the virtual keyboard is open, as phones,
  // tablets, etc. can still use external keyboards and mice.
  if ((input?.isTouchDevice ?? isTouchDevice()) && keyboardOpen) {
    return (
      <MobileFormattingToolbarController
        formattingToolbar={props.formattingToolbar}
        portalElement={props.portalElement}
      />
    );
  }

  return <DesktopFormattingToolbarController {...props} />;
};
