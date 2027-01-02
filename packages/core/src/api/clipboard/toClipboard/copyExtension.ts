import { Extension } from "@tiptap/core";
import { Fragment, Node, Slice } from "prosemirror-model";
import { NodeSelection, Plugin, TextSelection } from "prosemirror-state";
import { CellSelection } from "prosemirror-tables";
import { Transform } from "prosemirror-transform";
import type { EditorView } from "prosemirror-view";

import { normalizeImportedTables } from "../../../blocks/Table/normalizeImportedTables.js";
import { repairBlockTableCellBodies } from "../../../blocks/Table/repairBlockTableCellBodies.js";
import type { BlockNoteEditor } from "../../../editor/BlockNoteEditor.js";
import {
  BlockSchema,
  InlineContentSchema,
  StyleSchema,
} from "../../../schema/index.js";
import { isDOMElement } from "../../../util/browser.js";
import { detachedDoc } from "../../../util/detachedDoc.js";
import { createExternalHTMLExporter } from "../../exporters/html/externalHTMLExporter.js";
import {
  escapeMarkdownText,
  extractMathLatexSource,
  formatImageLink,
  formatLink,
} from "../../exporters/markdown/htmlToMarkdown.js";
import { cleanHTMLToMarkdown } from "../../exporters/markdown/markdownExporter.js";
import { fragmentToBlocks } from "../../nodeConversions/fragmentToBlocks.js";
import {
  contentNodeToInlineContent,
  contentNodeToTableContent,
} from "../../nodeConversions/nodeToBlock.js";
import { markBlockNoteClipboardHTML } from "../clipboardHTML.js";

function fragmentToExternalHTML<
  BSchema extends BlockSchema,
  I extends InlineContentSchema,
  S extends StyleSchema,
>(
  view: EditorView,
  selectedFragment: Fragment,
  editor: BlockNoteEditor<BSchema, I, S>,
) {
  let isWithinBlockContent = false;
  const { selection } = view.state;
  const isWithinTable = selection instanceof CellSelection;

  if (!isWithinTable) {
    // Checks whether block ancestry should be included when creating external
    // HTML. If the selection is within a block content node, the block ancestry
    // is excluded as we only care about the inline content.
    const fragmentWithoutParents = view.state.doc.slice(
      view.state.selection.from,
      view.state.selection.to,
      false,
    ).content;

    const children = [];
    for (let i = 0; i < fragmentWithoutParents.childCount; i++) {
      children.push(fragmentWithoutParents.child(i));
    }

    isWithinBlockContent =
      children.find(
        (child) =>
          child.type.isInGroup("bnBlock") ||
          child.type.name === "blockGroup" ||
          child.type.spec.group === "blockContent",
      ) === undefined;
    if (isWithinBlockContent) {
      selectedFragment = fragmentWithoutParents;
    } else if (selection instanceof TextSelection) {
      const { $from, from, to } = selection;
      for (let depth = $from.sharedDepth(to); depth > 0; depth--) {
        const node = $from.node(depth);
        if (node.type.name === "blockTableCellContent") {
          // Keep the selected blocks' nesting inside the cell, without the
          // table wrapper that would treat a partial block as a whole cell.
          const start = $from.start(depth);
          // A text selection can end partway through a nested rowspan.
          const clipped = node.slice(from - start, to - start, true);
          selectedFragment = normalizeImportedTables(
            node.copy(clipped.content),
          ).content;
          break;
        }
        // Don't treat a selection across nested cells as text in the outer cell.
        if (node.type.spec.tableRole === "table") {
          break;
        }
      }
    }
  }

  let externalHTML: string;

  const externalHTMLExporter = createExternalHTMLExporter(
    view.state.schema,
    editor,
  );

  if (isWithinTable) {
    const table = selection.$anchorCell.node(-1);
    // A whole-grid selection already includes its table; otherwise wrap the
    // selected rows so conversion can read their grid and headers.
    const selectedTable =
      selectedFragment.firstChild?.type === table.type
        ? selectedFragment.firstChild
        : table.copy(selectedFragment);
    if (table.type.name === "blockTable") {
      const container = selection.$anchorCell.node(-2);
      const blocks = fragmentToBlocks<BSchema, I, S>(
        Fragment.from(container.copy(Fragment.from(selectedTable))),
      );
      return {
        externalHTML: externalHTMLExporter.exportBlocks(blocks, {}),
        isWithinBlockContent: false,
      };
    }

    const ic = contentNodeToTableContent(
      selectedTable,
      editor.schema.inlineContentSchema,
      editor.schema.styleSchema,
    );

    // Wrap in table to ensure correct parsing by spreadsheet applications
    externalHTML = `<table>${externalHTMLExporter.exportInlineContent(
      ic as any,
      {},
    )}</table>`;
  } else if (isWithinBlockContent) {
    // first convert selection to blocknote-style inline content, and then
    // pass this to the exporter
    const ic = contentNodeToInlineContent(
      selectedFragment as any,
      editor.schema.inlineContentSchema,
      editor.schema.styleSchema,
    );
    externalHTML = externalHTMLExporter.exportInlineContent(ic, {});
  } else {
    const blocks = fragmentToBlocks<BSchema, I, S>(selectedFragment);
    externalHTML = externalHTMLExporter.exportBlocks(blocks, {});
  }
  return { externalHTML, isWithinBlockContent };
}

function inlineNodeToPlainText(node: globalThis.Node): string {
  if (node.nodeType === 3 /* Node.TEXT_NODE */) {
    return node.textContent ?? "";
  }
  if (node.nodeType !== 1 /* Node.ELEMENT_NODE */) {
    return "";
  }

  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  if (tag === "br") {
    return "\n";
  }

  if (tag === "math") {
    const latex = extractMathLatexSource(el)
      .split("\n")
      .map((line) => line.trim())
      .join(" ");
    return `$${latex}$`;
  }

  if (tag === "img") {
    const src = el.getAttribute("src") ?? "";
    const alt = el.getAttribute("alt") ?? "";
    return src ? formatImageLink(alt, src) : alt;
  }

  const content = Array.from(el.childNodes, inlineNodeToPlainText).join("");

  if (tag === "a") {
    const href = el.getAttribute("href") ?? "";
    if (!href) {
      return content;
    }
    return formatLink(escapeMarkdownText(content, false), href, content);
  }

  return content;
}

// Inline selections export without a block wrapper, so passing them to
// `cleanHTMLToMarkdown` treats `<br>` as empty and `<a>` as a block-level file
// link with trailing blank lines.
function inlineHTMLToPlainText(html: string): string {
  const container = detachedDoc().createElement("div");
  container.innerHTML = html;
  const text = Array.from(container.childNodes, inlineNodeToPlainText).join("");
  return text.trim() + "\n";
}

export function selectedFragmentToHTML<
  BSchema extends BlockSchema,
  I extends InlineContentSchema,
  S extends StyleSchema,
>(
  view: EditorView,
  editor: BlockNoteEditor<BSchema, I, S>,
): {
  clipboardHTML: string;
  externalHTML: string;
  markdown: string;
} {
  // Checks if a `blockContent` node is being copied and expands
  // the selection to the parent `blockContainer` node. This is
  // for the use-case in which only a block without content is
  // selected, e.g. an image block.
  if (
    "node" in view.state.selection &&
    (view.state.selection.node as Node).type.spec.group === "blockContent"
  ) {
    editor.transact((tr) =>
      tr.setSelection(
        new NodeSelection(tr.doc.resolve(view.state.selection.from - 1)),
      ),
    );
  }

  // Strip internal annotations from the copied content, not the source document.
  function removeIgnoredMarks(fragment: Fragment): Fragment {
    const children: Node[] = [];
    fragment.forEach((child) => {
      const unmarked = child.mark(
        child.marks.filter((mark) => !mark.type.spec.blocknoteIgnore),
      );
      children.push(
        unmarked.content.size > 0
          ? unmarked.copy(removeIgnoredMarks(unmarked.content))
          : unmarked,
      );
    });
    return Fragment.fromArray(children);
  }

  const { selection } = view.state;
  let selectedSlice = selection.content();
  if (selection instanceof CellSelection) {
    const table = selection.$anchorCell.node(-1);
    if (
      table.type.name === "blockTable" &&
      selectedSlice.content.firstChild?.type !== table.type
    ) {
      // Include the table marker in partial selections, and repair any blank
      // simple cells ProseMirror supplied when clipping merged cells.
      const { doc: selectedTable } = repairBlockTableCellBodies(
        new Transform(table.copy(selectedSlice.content)),
      );
      selectedSlice = new Slice(
        Fragment.from(selectedTable),
        selectedSlice.openStart,
        selectedSlice.openEnd,
      );
    }
  }

  // Uses default ProseMirror clipboard serialization.
  const clipboardHTML: string = view.serializeForClipboard(
    new Slice(
      removeIgnoredMarks(selectedSlice.content),
      selectedSlice.openStart,
      selectedSlice.openEnd,
    ),
  ).dom.innerHTML;

  const { externalHTML, isWithinBlockContent } = fragmentToExternalHTML<
    BSchema,
    I,
    S
  >(view, selectedSlice.content, editor);

  // Code blocks are treated differently for copying: text/plain is the raw
  // selected text instead of markdown.
  const { $from, $to } = view.state.selection;
  const parentBlockType = $from.parent.type.name;
  const parentBlockSpec =
    editor.schema.blockSpecs[parentBlockType as keyof BSchema];
  const isPurelyInsideCodeBlock =
    $from.sameParent($to) && parentBlockSpec?.implementation.meta.code === true;

  const markdown = isPurelyInsideCodeBlock
    ? view.state.doc.textBetween($from.pos, $to.pos)
    : isWithinBlockContent
      ? inlineHTMLToPlainText(externalHTML)
      : cleanHTMLToMarkdown(externalHTML);

  return { clipboardHTML, externalHTML, markdown };
}

const checkIfSelectionInNonEditableBlock = (view: EditorView) => {
  // Use ProseMirror's internal selection state to check for empty selection.
  // window.getSelection() returns null or a collapsed selection inside Shadow
  // DOM (Firefox, Safari, and Chromium edge cases), causing this guard to
  // misfire and silently skip clipboard writes. view.state.selection is always
  // accurate regardless of DOM mode.
  if (view.state.selection.empty) {
    return true;
  }

  // Let browser handle event if it's within a non-editable
  // "island". This means it's in selectable content within a
  // non-editable block. We only need to check one node as it's
  // not possible for the browser selection to start in an
  // editable block and end in a non-editable one.
  const selection = window.getSelection();
  if (selection && !selection.isCollapsed) {
    const focusNode = selection.focusNode;
    let element = isDOMElement(focusNode)
      ? focusNode
      : focusNode?.parentElement;
    while (element) {
      if (element.getAttribute("contenteditable") === "false") {
        return true;
      }

      element = element.parentElement;
    }
  }

  return false;
};

const copyToClipboard = <
  BSchema extends BlockSchema,
  I extends InlineContentSchema,
  S extends StyleSchema,
>(
  editor: BlockNoteEditor<BSchema, I, S>,
  view: EditorView,
  event: ClipboardEvent,
) => {
  // Stops the default browser copy behaviour.
  event.preventDefault();
  event.clipboardData!.clearData();

  const { clipboardHTML, externalHTML, markdown } = selectedFragmentToHTML(
    view,
    editor,
  );

  // TODO: Writing to other MIME types not working in Safari for
  //  some reason.
  event.clipboardData!.setData("blocknote/html", clipboardHTML);
  event.clipboardData!.setData(
    "text/html",
    markBlockNoteClipboardHTML(externalHTML),
  );
  event.clipboardData!.setData("text/plain", markdown);
};

export const createCopyToClipboardExtension = <
  BSchema extends BlockSchema,
  I extends InlineContentSchema,
  S extends StyleSchema,
>(
  editor: BlockNoteEditor<BSchema, I, S>,
) =>
  Extension.create<{ editor: BlockNoteEditor<BSchema, I, S> }, undefined>({
    name: "copyToClipboard",
    addProseMirrorPlugins() {
      return [
        new Plugin({
          props: {
            handleDOMEvents: {
              copy(view, event) {
                if (checkIfSelectionInNonEditableBlock(view)) {
                  return true;
                }

                copyToClipboard(editor, view, event);
                // Prevent default PM handler to be called
                return true;
              },
              cut(view, event) {
                if (checkIfSelectionInNonEditableBlock(view)) {
                  return true;
                }

                copyToClipboard(editor, view, event);
                if (view.editable) {
                  view.dispatch(view.state.tr.deleteSelection());
                }
                // Prevent default PM handler to be called
                return true;
              },
              // This is for the use-case in which only a block without content
              // is selected, e.g. an image block, and dragged (not using the
              // drag handle).
              dragstart(view, event) {
                // Checks if a `NodeSelection` is active.
                if (!("node" in view.state.selection)) {
                  return;
                }

                // Checks if a `blockContent` node is being dragged.
                if (
                  (view.state.selection.node as Node).type.spec.group !==
                  "blockContent"
                ) {
                  return;
                }

                // Expands the selection to the parent `blockContainer` node.
                editor.transact((tr) =>
                  tr.setSelection(
                    new NodeSelection(
                      tr.doc.resolve(view.state.selection.from - 1),
                    ),
                  ),
                );

                // Stops the default browser drag start behaviour.
                event.preventDefault();
                event.dataTransfer!.clearData();

                const { clipboardHTML, externalHTML, markdown } =
                  selectedFragmentToHTML(view, editor);

                // TODO: Writing to other MIME types not working in Safari for
                //  some reason.
                event.dataTransfer!.setData("blocknote/html", clipboardHTML);
                event.dataTransfer!.setData("text/html", externalHTML);
                event.dataTransfer!.setData("text/plain", markdown);

                // Prevent default PM handler to be called
                return true;
              },
            },
          },
        }),
      ];
    },
  });
