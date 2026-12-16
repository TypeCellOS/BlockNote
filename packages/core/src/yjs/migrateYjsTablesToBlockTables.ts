import * as Y from "yjs";
import UniqueID from "../extensions/tiptap-extensions/UniqueID/UniqueID.js";

/**
 * Replace simple tables in a fully loaded Yjs fragment and return their count.
 * Run with an exclusive writer before binding the editor. Persist the update
 * before reconnecting clients. Relative positions inside tables need remapping.
 */
export function migrateYjsTablesToBlockTables(fragment: Y.XmlFragment): number {
  const doc = fragment.doc;
  if (!doc) {
    throw new Error("Expected a fragment attached to a Y.Doc");
  }
  // Prepare every replacement before writing: transactions don't roll back.
  const replacements: (() => void)[] = [];
  function visit(parent: Y.XmlFragment) {
    parent.forEach((child, index) => {
      if (!(child instanceof Y.XmlElement)) {
        return;
      }
      if (child.nodeName !== "table") {
        visit(child);
        return;
      }
      const table = copyTableElement(child);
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

function copyTableElement(source: Y.XmlElement): Y.XmlElement {
  const name = source.nodeName;
  const node = new Y.XmlElement(name === "table" ? "blockTable" : name);
  for (const [key, value] of Object.entries(source.getAttributes())) {
    if (value !== undefined) {
      node.setAttribute(key, value);
    }
  }
  if (name === "tableCell" || name === "tableHeader") {
    const body = new Y.XmlElement("blockTableCellContent");
    source.forEach((child) => {
      if (
        !(child instanceof Y.XmlElement) ||
        child.nodeName !== "tableParagraph"
      ) {
        throw new Error("Expected tableParagraph in a simple table cell");
      }
      const paragraph = new Y.XmlElement("paragraph");
      child.forEach((inline) => paragraph.push([inline.clone()]));
      const container = new Y.XmlElement("blockContainer");
      container.setAttribute("id", UniqueID.options.generateID());
      container.push([paragraph]);
      body.push([container]);
    });
    node.push([body]);
  } else {
    if (name !== "table" && name !== "tableRow") {
      throw new Error("Expected a table row or cell");
    }
    source.forEach((child) => {
      if (child instanceof Y.XmlElement) {
        node.push([copyTableElement(child)]);
      }
    });
  }
  return node;
}
