// The entry point `@blocknote/xl-ai-lenses/react`: the UI of the document
// agent for a React app. The AI menu, with the button of the formatting
// toolbar and the item of the slash menu that open it, and the review panel. The texts of the UI
// are in the entry point `@blocknote/xl-ai-lenses/locales`: an app adds them
// to the dictionary of the editor (`dictionary: { ...en, ai: aiEn }`). An
// app imports `@blocknote/xl-ai-lenses/style.css` for the styles.
import "./style.css";

export { AIMenuExtension, type AIMenuState } from "./AIMenuExtension.js";
export {
  AIMenu,
  type AIMenuActions,
  AIMenuController,
  type AIMenuProps,
  type AIMenuStatus,
  type AIMenuSuggestionItem,
  getDefaultAIMenuItems,
  PromptSuggestionMenu,
  type PromptSuggestionMenuProps,
} from "./components/AIMenu/index.js";
export { agentAuthorLabel } from "./components/AttributionTooltip/index.js";
export { AIToolbarButton } from "./components/FormattingToolbar/index.js";
export { ReviewPanel } from "./components/ReviewPanel/index.js";
export { getAISlashMenuItems } from "./components/SuggestionMenu/index.js";
export { useAIDictionary } from "./hooks/index.js";
export type { AIDictionary } from "./i18n/index.js";
