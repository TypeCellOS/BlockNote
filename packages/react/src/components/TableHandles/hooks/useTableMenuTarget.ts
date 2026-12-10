import {
  TableBehaviorExtension,
  TableHandlesExtension,
} from "@blocknote/core/extensions";
import { useBlockNoteEditor } from "../../../hooks/useBlockNoteEditor.js";
import {
  useExtension,
  useExtensionState,
} from "../../../hooks/useExtension.js";

export function useTableMenuTarget<T extends "row" | "column" | "cell">(
  axis: T,
) {
  const editor = useBlockNoteEditor();
  const handles = useExtension(TableHandlesExtension);
  const behavior = editor.getExtension(TableBehaviorExtension);
  const state = useExtensionState(TableHandlesExtension);
  const menu =
    state?.kind === "menu" && state.activeMenu === axis ? state : undefined;
  const anchor = menu ?? (state?.kind === "hover" ? state : undefined);

  return {
    behavior,
    handles,
    target: anchor?.cell
      ? { id: anchor.blockId, axis, targetCell: anchor.cell }
      : undefined,
    getCurrentTarget(this: void) {
      const target = menu && handles.getMenuTarget(menu.session);
      return target && { ...target, axis };
    },
  };
}
