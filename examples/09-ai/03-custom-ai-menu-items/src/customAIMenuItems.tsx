import type { AIMenuSuggestionItem } from "@blocknote/xl-ai-lenses/react";
import { RiApps2AddFill, RiEmotionHappyFill } from "react-icons/ri";

// Custom item to make the text more informal.
export function makeInformal(): AIMenuSuggestionItem {
  return {
    key: "make_informal",
    title: "Make Informal",
    // Aliases used when filtering AI Menu items from
    // text in prompt input.
    aliases: ["informal", "make informal", "casual"],
    icon: <RiEmotionHappyFill size={18} />,
    onItemClick: (menu) => {
      // Sends a request about the selected text. The request also tells
      // the AI what it can change: here, only the selected text. The agent
      // has no setting for the operations that it can do.
      menu.submit(
        "Give the selected text a more informal (casual) tone. Change only the selected text: do not add or remove blocks.",
      );
    },
    size: "small",
  };
}

// Custom item to write about related topics.
export function addRelatedTopics(): AIMenuSuggestionItem {
  return {
    key: "add_related_topics",
    title: "Add Related Topics",
    // Aliases used when filtering AI Menu items from
    // text in prompt input.
    aliases: ["related topics", "find topics"],
    icon: <RiApps2AddFill size={18} />,
    onItemClick: (menu) => {
      // Sends a request about the place of the cursor. The request also
      // tells the AI what it can change: here, it only adds new content.
      menu.submit(
        "Think of some related topics to the current text and write a sentence about each. Only add new blocks: do not change or remove the text of the document.",
      );
    },
    size: "small",
  };
}
