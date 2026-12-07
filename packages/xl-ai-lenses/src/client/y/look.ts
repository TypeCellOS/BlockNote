import type { AttributionMarkStyleInfo } from "@blocknote/core/y";

// REVIEW: the look of the suggestions of the agent comes from the class
// override of core (`getAttributionMarkClassName`). Check this when you
// review: the override applies to each attribution mark of the editor, not
// only to the marks of the agent. It is correct only while only the agent
// suggests in this editor (the review of the Yjs 14 mode: the editor is
// locked). The later option is a change of core that gives the callback the
// user IDs of the mark, so that only the marks of the agent get this look.

/**
 * The classes of the suggestions in the Yjs 14 mode: the look of the
 * changes of the agent in the proposal mode (see `style.css`). An app gives
 * this function to the collaboration of the editor
 * (`getAttributionMarkClassName` of `withCollaboration`).
 */
export function agentSuggestionClassName({
  contentType,
  modificationType,
}: AttributionMarkStyleInfo): string {
  if (contentType === "block") {
    return `bn-ai-suggestion-${modificationType}-block`;
  }
  return `bn-ai-suggestion-${modificationType}`;
}
