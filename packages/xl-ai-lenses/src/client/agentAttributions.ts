// The agent as the source of a change. The user is the author of each
// change of the agent: the agent works for the user. The custom
// attributions of the change name the agent as its source. Core puts them on
// the mark of the change (`data-attribution-source="ai"`, see
// `createSuggestionMarkDOM` of core): the style of the package gives these
// marks the colors of the agent (`style.css`), and the attribution tooltip
// names the source (`agentAuthorLabel`).

/**
 * The custom attributions of each change of the agent. An app gives them to
 * its store with each change of the agent: for example, YHub takes them as
 * the `customAttributions` of the connection that writes the changes of the
 * agent. In the Yjs 14 mode, see `addAgentAttributions`.
 */
export const AGENT_ATTRIBUTIONS = { source: "ai" } as const;
