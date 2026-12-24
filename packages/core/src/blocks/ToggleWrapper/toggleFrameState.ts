import { defaultToggledState } from "./createToggleFrame.js";

export const toggleFrameState = {
  nodeView: defaultToggledState,
  // Full HTML expands toggles in forceToggleBlocksShow. Start closed so that
  // export skips browser storage and omits the editor's "Add block" button.
  dom: {
    get: () => false,
    set: () => {},
  },
};
