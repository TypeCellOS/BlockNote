import { TableReorderExtension } from "@blocknote/core/extensions";
import { useSyncExternalStore } from "react";
import { useBlockNoteEditor } from "../../../hooks/useBlockNoteEditor.js";

function subscribeToNothing() {
  return () => {};
}

export function useTableReorderState() {
  const editor = useBlockNoteEditor();
  const store = editor.getExtension(TableReorderExtension)?.store;
  function getSnapshot() {
    return store?.state;
  }
  return useSyncExternalStore(
    store?.subscribe ?? subscribeToNothing,
    getSnapshot,
    getSnapshot,
  );
}
