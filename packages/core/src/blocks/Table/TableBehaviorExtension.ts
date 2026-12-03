import { getNodeById } from "../../api/nodeUtil.js";
import { createExtension } from "../../editor/BlockNoteExtension.js";
import type { TableBehavior } from "./tableBehavior.js";

/** Runs table operations against the current editor document. */
export const TableBehaviorExtension = createExtension(({ editor }) => ({
  key: "table-behavior",

  insertRow(input: Parameters<TableBehavior["insertRow"]>[0]): boolean {
    return editor.transact((tr) => {
      const target = getNodeById(input.id, tr.doc);
      const type = target?.node.firstChild?.type.name;
      const behavior = type
        ? editor.schema.blockSpecs[type]?.implementation.tableBehavior
        : undefined;
      return behavior?.insertRow(input)(tr) ?? false;
    });
  },
}));
