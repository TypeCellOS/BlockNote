import type { User } from "@blocknote/core";

import type { AIDictionary } from "../../i18n/index.js";

// The agent as the author of a comment of the comments UI: a review card
// shows the reasons of the agent as its comments.

/**
 * The picture of the agent: a circle with a spark, as an SVG in a data
 * URL. A skin shows the picture of an author with an `img` element, thus
 * the agent needs one.
 * YED: let's use same icon as AIMenu for this one
 */
const AGENT_AVATAR = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="12" fill="#6e56cf"/><path d="M12 5l1.8 4.2L18 11l-4.2 1.8L12 17l-1.8-4.2L6 11l4.2-1.8z" fill="#fff"/></svg>',
)}`;

/**
 * The agent as the author of the comments of a review card.
 *
 * @internal
 */
export function agentAuthor(dict: AIDictionary): User {
  return {
    id: "ai",
    username: dict.review.agent_name,
    avatarUrl: AGENT_AVATAR,
  };
}
