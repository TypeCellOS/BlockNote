import { TableHandlesExtension } from "@blocknote/core/extensions";
import { useEffect, useRef } from "react";
import { useBlockNoteEditor } from "../../../hooks/useBlockNoteEditor.js";
import { useExtension } from "../../../hooks/useExtension.js";

export function useTableMenu(menu: "row" | "column" | "cell") {
  const editor = useBlockNoteEditor();
  const handles = useExtension(TableHandlesExtension);
  const session = useRef<symbol>(undefined);

  useEffect(() => {
    return () => {
      if (session.current !== undefined) {
        handles.closeMenu(session.current);
        session.current = undefined;
      }
    };
  }, [handles, menu]);

  return function onOpenChange(open: boolean) {
    if (open) {
      session.current ??= handles.openMenu(menu);
    } else if (session.current !== undefined) {
      const closing = session.current;
      session.current = undefined;
      if (handles.closeMenu(closing) || !handles.store.state) {
        editor.focus();
      }
    }
  };
}
