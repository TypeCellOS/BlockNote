/* oxlint-disable blocknote-dom/no-active-document -- The snapshot copies DOM already rendered by this editor. */
import type { Rect } from "prosemirror-tables";
import type { EditorView } from "prosemirror-view";

/** Snapshot exactly the strip being moved, keeping spans within that strip. */
function cloneTableStrip(
  body: HTMLTableSectionElement,
  { top, bottom, left, right }: Rect,
  sourceCells: ReadonlySet<Node | null>,
): HTMLTableElement | undefined {
  const sourceTable = body.closest("table");
  if (!sourceTable) {
    return;
  }

  const doc = body.ownerDocument;
  const table = doc.createElement("table");
  const columns = doc.createElement("colgroup");
  let width = 0;
  for (const column of Array.from(
    sourceTable.querySelectorAll(":scope > colgroup > col"),
  ).slice(left, right)) {
    const size = column.getBoundingClientRect().width;
    const clone = doc.createElement("col");
    clone.style.width = `${size}px`;
    columns.appendChild(clone);
    width += size;
  }
  table.style.setProperty("width", `${width}px`, "important");
  table.appendChild(columns);

  const rows = table.createTBody();
  // DOM cell indexes differ from grid columns when cells span rows or columns.
  for (const row of Array.from(body.rows).slice(top, bottom)) {
    const clone = row.cloneNode(false) as HTMLTableRowElement;
    rows.appendChild(clone);
    clone.style.height = `${row.getBoundingClientRect().height}px`;
    for (const cell of row.cells) {
      if (sourceCells.has(cell)) {
        clone.appendChild(cell.cloneNode(true));
      }
    }
  }
  return table.querySelector("td, th") ? table : undefined;
}

function cleanTableSnapshot(table: HTMLTableElement) {
  // Embeds can prevent native drag capture. Editing widgets and selected
  // cells also don't belong to the content snapshot.
  table
    .querySelectorAll(
      ".column-resize-handle, .ProseMirror-gapcursor, iframe, embed, object",
    )
    .forEach((node) => node.remove());
  table
    .querySelectorAll(".ProseMirror-selectednode, .selectedCell")
    .forEach((node) =>
      node.classList.remove("ProseMirror-selectednode", "selectedCell"),
    );
  table.querySelectorAll("[id]").forEach((node) => node.removeAttribute("id"));
}

function createTableDragPreview(
  view: EditorView,
  frame: HTMLElement,
  body: HTMLTableSectionElement,
  rect: Rect,
  cellPositions: number[],
): HTMLElement | undefined {
  const sourceCells = new Set(cellPositions.map((pos) => view.nodeDOM(pos)));
  const table = cloneTableStrip(body, rect, sourceCells);
  if (!table) {
    return;
  }
  cleanTableSnapshot(table);

  // Match editor styles without copying the theme root or scrolling wrappers.
  const preview = body.ownerDocument.createElement("div");
  preview.className = view.dom.className;
  preview.classList.remove("ProseMirror-focused");
  const block = frame.cloneNode(false) as HTMLElement;
  block.classList.remove("ProseMirror-selectednode");
  block.removeAttribute("id");
  block.appendChild(table);
  preview.appendChild(block);
  preview.dir = getComputedStyle(body).direction;
  preview.classList.add("bn-table-drag-preview");
  return preview;
}

export function setTableDragImage(
  view: EditorView,
  frame: HTMLElement,
  body: HTMLTableSectionElement,
  rect: Rect,
  cellPositions: number[],
  event: Partial<Pick<DragEvent, "dataTransfer">>,
): HTMLElement | undefined {
  if (!event.dataTransfer) {
    return undefined;
  }
  const preview = createTableDragPreview(
    view,
    frame,
    body,
    rect,
    cellPositions,
  );
  const doc = view.dom.ownerDocument;
  const image = preview ?? doc.createElement("div");
  if (!preview) {
    // Suppress the browser's default ghost if no cells rendered.
    image.className = "bn-table-drag-preview-empty";
    image.textContent = "_";
  }
  image.setAttribute("aria-hidden", "true");
  image.inert = true;

  // Keep the preview attached and paintable until drag end: Firefox and
  // Safari can capture it after dragstart returns.
  view.dom.after(image);
  const hotspot = preview ? 16 : 0;
  event.dataTransfer.setDragImage(image, hotspot, hotspot);
  event.dataTransfer.effectAllowed = "move";
  return image;
}
