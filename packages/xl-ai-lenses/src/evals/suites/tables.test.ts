import type { Block } from "@blocknote/core";
import { describe, expect } from "vite-plus/test";

import { checkCase, startDocument } from "../scenario/testUtil.js";
import { tableScenarios } from "./tables.js";

type AnyBlock = Block<any, any, any>;

/** The table of a document, with a change to its content. */
function withTableContent(
  blocks: AnyBlock[],
  change: (content: any) => unknown,
): AnyBlock[] {
  return blocks.map((block) =>
    block.type === "table"
      ? ({ ...block, content: change(block.content) } as AnyBlock)
      : block,
  );
}

/** The document with a different text in one cell of its table. */
function withCellText(
  blocks: AnyBlock[],
  row: number,
  column: number,
  text: string,
): AnyBlock[] {
  return withTableContent(blocks, (content) => ({
    ...content,
    rows: content.rows.map((entry: any, rowIndex: number) => {
      if (rowIndex !== row) {
        return entry;
      }
      return {
        ...entry,
        cells: entry.cells.map((cell: any, columnIndex: number) => {
          if (columnIndex !== column) {
            return cell;
          }
          return { ...cell, content: [{ type: "text", text, styles: {} }] };
        }),
      };
    }),
  }));
}

describe("table cases", () => {
  it("the table of each case has a header row", () => {
    for (const scenario of tableScenarios) {
      const tables = startDocument(scenario).filter(
        (block) => block.type === "table",
      );
      expect(
        tables.map((table) => (table.content as any).headerRows),
        scenario.name,
      ).toEqual([1]);
    }
  });

  it("a correct change that loses the header row fails the case", () => {
    const scenario = tableScenarios[0];
    // The correct result of the first case: the price of the Team plan.
    const correct = withCellText(startDocument(scenario), 2, 1, "15 euros");
    expect(checkCase(scenario, correct).pass).toBe(true);
    const withoutHeader = withTableContent(correct, (content) => ({
      ...content,
      headerRows: undefined,
    }));
    expect(checkCase(scenario, withoutHeader).pass).toBe(false);
  });
});
