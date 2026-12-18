import { type AuthorLabelInfo, defaultAuthorLabel } from "@blocknote/react";

import { AGENT_ATTRIBUTIONS } from "../../../client/index.js";
import { aiDictionaryOf } from "../../i18n/index.js";

/**
 * The authors of a change in the attribution tooltip of core, with the AI as
 * the source of a change of the agent: for example "Inserted by: Alice (with
 * AI)". A change of the agent has the custom attributions of the agent
 * (`AGENT_ATTRIBUTIONS`). An app of the Yjs 14 mode gives this function to
 * the `AttributionTooltipController` of `@blocknote/react` (`authorLabel`).
 */
export function agentAuthorLabel(info: AuthorLabelInfo): string {
  const users = defaultAuthorLabel(info);
  const ofAgent = Object.entries(AGENT_ATTRIBUTIONS).every(
    ([name, value]) => info.customAttributions[name] === value,
  );
  if (!ofAgent) {
    return users;
  }
  const dict = aiDictionaryOf(info.dictionary);
  if (users === "") {
    return dict.review.agent_name;
  }
  return dict.review.with_ai(users);
}
