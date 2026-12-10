// The address of the page names what the page shows: the mode, the display,
// the direct mode, the document and the chat
// (`?mode=yjs&direct=true&doc=<ID>&chat=<ID>`). A different
// document or chat is a new load of the page: the page has no code that
// changes its document or its chat while it runs, and the back button of
// the browser works with no code of the page.

/** The parts of the address that the page reads. */
type AddressPart = "mode" | "display" | "direct" | "doc" | "chat";

/** The value of a part of the address of the page, if it has one. */
export function addressPart(name: AddressPart): string | undefined {
  return new URLSearchParams(window.location.search).get(name) ?? undefined;
}

/**
 * Writes an ID that the load made into the address, with no new load and
 * no new entry in the history of the browser. A reload, and a different
 * tab with the same address, then show the same document or chat.
 */
export function writeAddressPart(name: "doc" | "chat", id: string): void {
  const parts = new URLSearchParams(window.location.search);
  parts.set(name, id);
  window.history.replaceState(window.history.state, "", `?${parts}`);
}

/**
 * Loads the page again with a different address: the parts in `remove` go,
 * then the parts in `set` get their values. A load without a document or a
 * chat in its address makes a new one. The back button shows the page
 * before.
 */
export function loadAddress(change: {
  remove: ("display" | "direct" | "doc" | "chat")[];
  set?: { mode?: string; display?: string; direct?: string };
}): void {
  const parts = new URLSearchParams(window.location.search);
  for (const name of change.remove) {
    parts.delete(name);
  }
  for (const [name, value] of Object.entries(change.set ?? {})) {
    if (value !== undefined) {
      parts.set(name, value);
    }
  }
  window.location.search = parts.toString();
}
