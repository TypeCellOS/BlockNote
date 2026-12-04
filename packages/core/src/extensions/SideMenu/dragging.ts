import { Node } from "prosemirror-model";
import { Selection } from "prosemirror-state";
import { EditorView } from "prosemirror-view";

import { createExternalHTMLExporter } from "../../api/exporters/html/externalHTMLExporter.js";
import { cleanHTMLToMarkdown } from "../../api/exporters/markdown/markdownExporter.js";
import { fragmentToBlocks } from "../../api/nodeConversions/fragmentToBlocks.js";
import { getNodeById } from "../../api/nodeUtil.js";
import { Block } from "../../blocks/defaultBlocks.js";
import type { BlockNoteEditor } from "../../editor/BlockNoteEditor.js";
import { applyBlockNoteRootTheme } from "../../util/applyBlockNoteRootTheme.js";
import { isDOMHTMLElement } from "../../util/browser.js";
import {
  BlockSchema,
  InlineContentSchema,
  StyleSchema,
} from "../../schema/index.js";
import { MultipleNodeSelection } from "./MultipleNodeSelection.js";
import { captureDragSelection } from "./dragSelection.js";

let dragImageElement: HTMLElement | undefined;

function blockPositionsFromSelection(selection: Selection, doc: Node) {
  // Absolute positions just before the first block spanned by the selection, and just after the last block. Having the
  // selection start and end just before and just after the target blocks ensures no whitespace/line breaks are left
  // behind after dragging & dropping them.
  let beforeFirstBlockPos: number;
  let afterLastBlockPos: number;

  // Even the user starts dragging blocks but drops them in the same place, the selection will still be moved just
  // before & just after the blocks spanned by the selection, and therefore doesn't need to change if they try to drag
  // the same blocks again. If this happens, the anchor & head move out of the block content node they were originally
  // in. If the anchor should update but the head shouldn't and vice versa, it means the user selection is outside a
  // block content node, which should never happen.
  const selectionStartInBlockContent =
    doc.resolve(selection.from).node().type.spec.group === "blockContent";
  const selectionEndInBlockContent =
    doc.resolve(selection.to).node().type.spec.group === "blockContent";

  // Ensures that entire outermost nodes are selected if the selection spans multiple nesting levels.
  const minDepth = Math.min(selection.$anchor.depth, selection.$head.depth);

  if (selectionStartInBlockContent && selectionEndInBlockContent) {
    // Absolute positions at the start of the first block in the selection and at the end of the last block. User
    // selections will always start and end in block content nodes, but we want the start and end positions of their
    // parent block nodes, which is why minDepth - 1 is used.
    const startFirstBlockPos = selection.$from.start(minDepth - 1);
    const endLastBlockPos = selection.$to.end(minDepth - 1);

    // Shifting start and end positions by one moves them just outside the first and last selected blocks.
    beforeFirstBlockPos = doc.resolve(startFirstBlockPos - 1).pos;
    afterLastBlockPos = doc.resolve(endLastBlockPos + 1).pos;
  } else {
    beforeFirstBlockPos = selection.from;
    afterLastBlockPos = selection.to;
  }

  return { from: beforeFirstBlockPos, to: afterLastBlockPos };
}

function setDragImage(view: EditorView, from: number, to = from) {
  if (from === to) {
    // Moves to position to be just after the first (and only) selected block.
    to += view.state.doc.resolve(from + 1).node().nodeSize;
  }

  // A copy of the element that holds the dragged blocks, without its other
  // children: a copy of each dragged block's element. The holding element can
  // have no box of its own (`display: contents`, e.g. the slot of a React
  // layout block), but the preview needs one.
  // oxlint-disable-next-line blocknote-dom/no-active-document -- The drag preview is a copy of the editor's own DOM, not content from outside.
  const blocks = view.domAtPos(from).node.cloneNode(false) as HTMLElement;
  blocks.style.removeProperty("display");
  for (let pos = from; pos < to; pos += view.state.doc.nodeAt(pos)!.nodeSize) {
    const blockDOM = view.nodeDOM(pos);
    if (!blockDOM) {
      throw new Error(`The dragged block at ${pos} has no DOM.`);
    }
    // oxlint-disable-next-line blocknote-dom/no-active-document -- The drag preview is a copy of the editor's own DOM, not content from outside.
    blocks.appendChild(blockDOM.cloneNode(true));
  }

  // Browsers may have CORS policies which prevents iframes from being
  // manipulated, so better to stay on the safe side and remove them from the
  // drag preview. The drag preview doesn't work with embedded documents
  // (iframe/embed/object) anyway, and including an <embed> (e.g. a PDF)
  // can prevent the drag from initiating at all.
  blocks
    .querySelectorAll("iframe, embed, object")
    .forEach((el) => el.parentElement?.removeChild(el));

  // The preview is outside the editor, so it copies what styles the blocks
  // there: the theme of the editor's container (classes, color scheme, theme
  // variables), the editor's classes, and the blocks' width, so that text
  // wraps and images scale as in the editor.
  const container = view.dom.parentElement?.closest(".bn-root");
  const preview =
    // oxlint-disable-next-line blocknote-dom/no-active-document -- The drag preview is a copy of the editor's own DOM, not content from outside.
    (container?.cloneNode(false) as HTMLElement | undefined) ??
    document.createElement("div");
  // Keep skin-specific attributes from the clone, but apply only its theme,
  // not application layout. React's portal roots use the same theme contract.
  preview.removeAttribute("style");
  if (isDOMHTMLElement(container)) {
    applyBlockNoteRootTheme(preview, {
      className: container.className,
      colorScheme: container.getAttribute("data-color-scheme"),
      style: container.style,
    });
  }
  preview.removeAttribute("id");
  preview.classList.add("bn-drag-preview");
  const editor = document.createElement("div");
  editor.className = view.dom.className;
  editor.appendChild(blocks);
  preview.appendChild(editor);

  // The preview is mounted outside the editor's direction-inheriting tree.
  preview.style.direction = getComputedStyle(view.dom).direction;
  Object.assign(editor.style, {
    width: "var(--bn-drag-source-width)",
    height: "auto",
    minHeight: "0",
    maxHeight: "none",
    margin: "0",
    padding: "0",
    overflow: "visible",
  });
  preview.style.setProperty(
    "--bn-drag-source-width",
    `${(view.nodeDOM(from) as HTMLElement).offsetWidth}px`,
  );

  // dataTransfer.setDragImage(element) only works if element is attached to the DOM.
  unsetDragImage(view.root);
  dragImageElement = preview;
  if (view.root instanceof ShadowRoot) {
    view.root.appendChild(dragImageElement);
  } else {
    view.root.body.appendChild(dragImageElement);
  }
}

export function unsetDragImage(rootEl: Document | ShadowRoot) {
  if (dragImageElement !== undefined) {
    if (rootEl instanceof ShadowRoot) {
      rootEl.removeChild(dragImageElement);
    } else {
      rootEl.body.removeChild(dragImageElement);
    }

    dragImageElement = undefined;
  }
}

/** Reuse the themed native preview as a small, non-interactive touch thumbnail. */
export function moveTouchDragImage(x: number, y: number, source: HTMLElement) {
  const preview = dragImageElement;
  if (!preview) {
    return;
  }
  if (!preview.classList.contains("bn-touch-drag-preview")) {
    preview.classList.add("bn-touch-drag-preview");
    // Keep the grabbed point under the finger even when a large block is scaled
    // down. Cache it before scrolling changes the source's position.
    const rect = source.getBoundingClientRect();
    const offsetX = ((x - rect.left) / rect.width) * preview.offsetWidth;
    const offsetY = ((y - rect.top) / rect.height) * preview.offsetHeight;
    preview.style.setProperty(
      "--bn-touch-drag-width",
      String(preview.offsetWidth),
    );
    preview.style.setProperty(
      "--bn-touch-drag-height",
      String(preview.offsetHeight),
    );
    preview.style.setProperty("--bn-touch-drag-grab-x", `${offsetX}px`);
    preview.style.setProperty("--bn-touch-drag-grab-y", `${offsetY}px`);
  }
  preview.style.setProperty("--bn-touch-drag-x", `${x}px`);
  preview.style.setProperty("--bn-touch-drag-y", `${y}px`);
}

export function dragStart<
  BSchema extends BlockSchema,
  I extends InlineContentSchema,
  S extends StyleSchema,
>(
  e: { dataTransfer: DataTransfer | null; clientY: number },
  block: Block<BSchema, I, S>,
  editor: BlockNoteEditor<BSchema, I, S>,
) {
  if (!e.dataTransfer) {
    return;
  }

  if (editor.headless) {
    return;
  }
  const view = editor.prosemirrorView;

  const posInfo = getNodeById(block.id, view.state.doc);
  if (!posInfo) {
    throw new Error(`Block with ID ${block.id} not found`);
  }
  const pos = posInfo.posBeforeNode;

  if (pos != null) {
    const selection = view.state.selection;
    const doc = view.state.doc;

    const { from, to } = blockPositionsFromSelection(selection, doc);

    const draggedBlockInSelection = from <= pos && pos < to;
    const multipleBlocksSelected =
      selection.$anchor.node() !== selection.$head.node() ||
      (selection instanceof MultipleNodeSelection &&
        selection.nodes.length > 1);

    if (draggedBlockInSelection && multipleBlocksSelected) {
      view.dispatch(
        view.state.tr.setSelection(MultipleNodeSelection.create(doc, from, to)),
      );
      setDragImage(view, from, to);
    } else {
      // Unlike NodeSelection, this restores a visible selection on undo.
      view.dispatch(
        view.state.tr.setSelection(
          MultipleNodeSelection.create(doc, pos, pos + posInfo.node.nodeSize),
        ),
      );
      setDragImage(view, pos);
    }

    const selectedSlice = view.state.selection.content();
    const schema = editor.pmSchema;

    const clipboardHTML =
      view.serializeForClipboard(selectedSlice).dom.innerHTML;

    const externalHTMLExporter = createExternalHTMLExporter(schema, editor);

    const blocks = fragmentToBlocks(selectedSlice.content);
    const externalHTML = externalHTMLExporter.exportBlocks(blocks, {});

    const plainText = cleanHTMLToMarkdown(externalHTML);

    e.dataTransfer.clearData();
    captureDragSelection(e.dataTransfer, selection, view.state.selection);
    e.dataTransfer.setData("blocknote/html", clipboardHTML);
    // The type of the dragged blocks' parent. The editors parse the blocks
    // into it (see `blockDropHandling.ts`), so that a block that only this
    // parent can hold is not wrapped in a new copy of it.
    e.dataTransfer.setData(
      "blocknote/parent",
      view.state.selection.$from.parent.type.name,
    );
    e.dataTransfer.setData("text/html", externalHTML);
    e.dataTransfer.setData("text/plain", plainText);
    e.dataTransfer.effectAllowed = "move";
    const dragImage = dragImageElement!;
    // Anchor at the gutter-facing edge: RTL blocks extend left of the pointer.
    const offsetX =
      getComputedStyle(view.dom).direction === "rtl"
        ? dragImage.getBoundingClientRect().width
        : 0;
    e.dataTransfer.setDragImage(dragImage, offsetX, 0);
  }
}
