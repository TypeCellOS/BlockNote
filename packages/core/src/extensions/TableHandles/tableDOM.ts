import type { Node } from "prosemirror-model";
import type { EditorView } from "prosemirror-view";
import { getNodeById } from "../../api/nodeUtil.js";
import { isDOMHTMLElement } from "../../util/browser.js";

export function findTableNode(id: string, doc: Node) {
  const block = getNodeById(id, doc);
  const type = block?.node.firstChild?.type.name;
  if (block && (type === "table" || type === "blockTable")) {
    return { block, type, pos: block.posBeforeNode + 1 };
  }
  return undefined;
}

export function getTableDOM(view: EditorView, id: string) {
  const table = findTableNode(id, view.state.doc);
  if (!table) {
    return undefined;
  }

  // Resolve the node view's direct DOM: rich cells can render their own tables.
  const frame = view.nodeDOM(table.pos);
  if (!isDOMHTMLElement(frame) || !frame.isConnected) {
    return undefined;
  }
  const wrapper = frame.querySelector(":scope > .tableWrapper");
  const body = wrapper?.querySelector<HTMLTableSectionElement>(
    ":scope > .tableWrapper-inner > table > tbody",
  );
  if (!body) {
    return undefined;
  }
  return { frame, wrapper, body, ...table };
}
