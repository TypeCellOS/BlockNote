import type { CustomAttributions, Dictionary } from "@blocknote/core";

/**
 * The authors of a change, as an {@link AuthorLabel} receives them: their
 * usernames, the custom attributions of the change (e.g. `{ source: "ai" }`,
 * see `mapAttributionToMark` of `@blocknote/core/y`), and the active
 * dictionary for localization.
 */
export type AuthorLabelInfo = {
  /** The usernames of the authors (or their raw ids). Empty when no author is named. */
  users: string[];
  /** The custom attributions of the change, by name. */
  customAttributions: CustomAttributions;
  /** The active editor dictionary, for localizing the label. */
  dictionary: Dictionary;
};

/**
 * Turns the authors of a change into the label of the attribution tooltip
 * (e.g. `"Alice"` in `"Inserted by: Alice"`). An empty label gives the text
 * without authors (e.g. `"Inserted"`). Pass a custom implementation to
 * `AttributionTooltipController` to name a source of a change, e.g.
 * `"Alice (with AI)"` for a change with the custom attribution
 * `source: "ai"`.
 */
export type AuthorLabel = (info: AuthorLabelInfo) => string;

/** The default {@link AuthorLabel}: the usernames, separated by `", "`. */
export const defaultAuthorLabel: AuthorLabel = ({ users }) => users.join(", ");
