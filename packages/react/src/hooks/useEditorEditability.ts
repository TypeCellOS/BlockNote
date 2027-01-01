import type { BlockNoteEditor } from "@blocknote/core";
import { useCallback, useSyncExternalStore } from "react";

/** Subscribe to the editor's current editability. */
export function useEditorEditability(
  editor: Pick<BlockNoteEditor, "isEditable" | "onEditableChange">,
) {
  const subscribe = useCallback(
    (callback: () => void) => editor.onEditableChange(callback),
    [editor],
  );
  const getSnapshot = useCallback(() => editor.isEditable, [editor]);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
