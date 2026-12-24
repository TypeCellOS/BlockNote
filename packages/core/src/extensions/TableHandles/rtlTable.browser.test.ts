import { assert, expect } from "vite-plus/test";
import { TableReorderExtension } from "./TableReorder.js";
import type { PartialBlock } from "../../blocks/defaultBlocks.js";

const initialContent = [
  {
    id: "table",
    type: "table",
    content: {
      type: "tableContent",
      rows: [{ cells: ["A", "B", "C"] }],
    },
  },
] satisfies PartialBlock[];

it.for([
  ["ltr", 0, 2],
  ["rtl", 0, 2],
  ["rtl", 2, 0],
] as const)(
  "%s column reorder from %s to %s marks the target's inline edge",
  async ([dir, from, to], { setupEditor }) => {
    const { editor } = await setupEditor({
      mountType: "dom",
      initialContent,
      disableExtensions: ["tableHandles"],
    });
    const container = editor.domElement!;
    container.dir = dir;
    const reorder = editor.getExtension(TableReorderExtension)!;
    const cells = container.querySelectorAll("td");
    const start = cells[from].getBoundingClientRect();
    const dataTransfer = new DataTransfer();
    const drag = reorder.startDrag(
      { id: "table", axis: "column", source: { row: 0, col: from } },
      new DragEvent("dragstart", {
        clientX: start.x,
        clientY: start.y,
        dataTransfer,
      }),
    );
    assert(drag);
    const preview = container.parentElement!.querySelector(
      ".bn-table-drag-preview",
    );
    assert(preview);
    expect(getComputedStyle(preview).direction).toBe(dir);
    const target = cells[to].getBoundingClientRect();
    cells[to].dispatchEvent(
      new DragEvent("dragover", {
        bubbles: true,
        cancelable: true,
        clientX: target.x + target.width / 2,
        clientY: target.y + target.height / 2,
        dataTransfer,
      }),
    );
    const indicator = container.querySelector<HTMLElement>(
      ".bn-table-drop-cursor",
    )!;
    expect(indicator).toBe(cells[to]);
    const leftEdge = (dir === "rtl") === to > from;
    const marker = getComputedStyle(indicator, "::before");
    expect(leftEdge ? marker.left : marker.right).toBe("-2px");
    cells[to].dispatchEvent(
      new DragEvent("drop", {
        bubbles: true,
        cancelable: true,
        dataTransfer,
        clientX: target.x + target.width / 2,
        clientY: target.y + target.height / 2,
      }),
    );
    expect(drag.signal.aborted).toBe(true);
    expect(
      [...container.querySelectorAll("td")].map((cell) => cell.textContent),
    ).toEqual(from === 0 ? ["B", "C", "A"] : ["C", "A", "B"]);
  },
);
