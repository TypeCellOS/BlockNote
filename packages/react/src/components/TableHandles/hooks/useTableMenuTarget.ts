import {
  TableBehaviorExtension,
  TableHandlesExtension,
} from "@blocknote/core/extensions";
import { useBlockNoteEditor } from "../../../hooks/useBlockNoteEditor.js";
import {
  useExtension,
  useExtensionState,
} from "../../../hooks/useExtension.js";

type TableMenuAxis = "row" | "column" | "cell";
type TableHandles = ReturnType<ReturnType<typeof TableHandlesExtension>>;
type TableMenuTarget<Axis extends TableMenuAxis> = Omit<
  NonNullable<ReturnType<TableHandles["getMenuTarget"]>>,
  "axis"
> & { axis: Axis };

export function useTableMenuTarget<Axis extends TableMenuAxis>(
  axis: Axis,
): {
  behavior: ReturnType<ReturnType<typeof TableBehaviorExtension>> | undefined;
  handles: TableHandles;
  target: TableMenuTarget<Axis> | undefined;
  getCurrentTarget(this: void): TableMenuTarget<Axis> | undefined;
} {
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
