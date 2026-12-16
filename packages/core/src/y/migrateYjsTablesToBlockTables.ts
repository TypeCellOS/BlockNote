import * as Y from "@y/y";
import UniqueID from "../extensions/tiptap-extensions/UniqueID/UniqueID.js";

/**
 * Replace simple tables in a fully loaded @y/y fragment and return their count.
 * Run with an exclusive writer before binding the editor. Persist the update
 * before reconnecting clients. Relative positions inside tables need remapping.
 */
export function migrateYjsTablesToBlockTables(fragment: Y.Node): number {
  const doc = fragment.doc;
  if (!doc) {
    throw new Error("Expected a fragment attached to a Y.Doc");
  }
  // Prepare every replacement before writing: transactions don't roll back.
  const replacements: (() => void)[] = [];
  function visit(parent: Y.Node) {
    parent.forEach((child, index) => {
      if (!(child instanceof Y.Node)) {
        return;
      }
      if (child.name !== "table") {
        visit(child);
        return;
      }
      const table = copyTableNode(child);
      replacements.push(() => {
        parent.delete(index, 1);
        parent.insert(index, [table]);
      });
    });
  }
  visit(fragment);
  if (replacements.length) {
    doc.transact(() => replacements.forEach((replace) => replace()));
  }
  return replacements.length;
}

function copyTableNode(source: Y.Node): Y.Node {
  const node = new Y.Node(source.name === "table" ? "blockTable" : source.name);
  source.forEachAttr((value, key) => node.setAttr(key, value));
  // Detached Y.Nodes don't track length for push; insert the children together.
  const children: Y.Node[] = [];
  if (source.name === "tableCell" || source.name === "tableHeader") {
    const body = new Y.Node("blockTableCellContent");
    source.forEach((child) => {
      if (!(child instanceof Y.Node) || child.name !== "tableParagraph") {
        throw new Error("Expected tableParagraph in a simple table cell");
      }
      const paragraph = new Y.Node("paragraph");
      paragraph.applyDelta(child.toDeltaDeep());
      const container = new Y.Node("blockContainer");
      container.setAttr("id", UniqueID.options.generateID());
      container.insert(0, [paragraph]);
      children.push(container);
    });
    body.insert(0, children);
    node.insert(0, [body]);
  } else {
    if (source.name !== "table" && source.name !== "tableRow") {
      throw new Error("Expected a table row or cell");
    }
    source.forEach((child) => {
      if (child instanceof Y.Node) {
        children.push(copyTableNode(child));
      }
    });
    node.insert(0, children);
  }
  return node;
}
