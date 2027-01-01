import { Extension } from "@tiptap/core";
import { Fragment, Node, Slice } from "prosemirror-model";
import {
  EditorState,
  NodeSelection,
  Plugin,
  Selection,
  TextSelection,
} from "prosemirror-state";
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
import { createExternalHTMLExporter } from "../../exporters/html/externalHTMLExporter.js";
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
  const selection = getSelectionToCopy(view.state, editor);
  let isWithinBlockContent = false;
  const isWithinTable = selection instanceof CellSelection;

  if (!isWithinTable) {
    // Checks whether block ancestry should be included when creating external
    // HTML. If the selection is within a block content node, the block ancestry
    // is excluded as we only care about the inline content.
    const fragmentWithoutParents = view.state.doc.slice(
      selection.from,
      selection.to,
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
      return externalHTMLExporter.exportBlocks(blocks, {});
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
  return externalHTML;
}

/**
 * Content with a preview (e.g. an equation) keeps its source in a popup that
 * is hidden until the selection enters it. Copying should act on what the user
 * sees, so the selection to copy is adjusted:
 * - A collapsed selection in a source (e.g. right after clicking the preview)
 *   copies the whole content.
 * - A selection with only one end in an inline source copies the whole inline
 *   content, instead of an open slice of it that pastes as plain text.
 * A selection within a single source is copied as is.
 */
function getSelectionToCopy(
  state: EditorState,
  editor: BlockNoteEditor<any, any, any>,
): Selection {
  const { selection } = state;
  if (!(selection instanceof TextSelection)) {
    return selection;
  }

  const { $from, $to } = selection;
  function inlineHasPreview(node: Node) {
    return !!editor.schema.inlineContentSpecs[node.type.name]?.implementation
      ?.meta?.hasPreview;
  }
  function blockHasPreview(node: Node) {
    return (
      node.type.spec.group === "blockContent" &&
      !!editor.schema.blockSpecs[node.type.name]?.implementation?.meta
        ?.hasPreview
    );
  }

  if (selection.empty) {
    if (inlineHasPreview($from.parent)) {
      return TextSelection.create(state.doc, $from.before(), $from.after());
    }
    if (blockHasPreview($from.parent)) {
      // Selects the parent `blockContainer`, like copying a block without
      // inline content does.
      return NodeSelection.create(state.doc, $from.before($from.depth - 1));
    }
    return selection;
  }

  if ($from.sameParent($to)) {
    return selection;
  }

  const from = inlineHasPreview($from.parent) ? $from.before() : $from.pos;
  const to = inlineHasPreview($to.parent) ? $to.after() : $to.pos;
  if (from === $from.pos && to === $to.pos) {
    return selection;
  }
  return TextSelection.create(state.doc, from, to);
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

  const selection = getSelectionToCopy(view.state, editor);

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

  const externalHTML = fragmentToExternalHTML<BSchema, I, S>(
    view,
    selectedSlice.content,
    editor,
  );

  // Code blocks are treated differently for copying: text/plain is the raw
  // selected text instead of markdown.
  const { $from, $to } = selection;
  const parentBlockType = $from.parent.type.name;
  const parentBlockSpec =
    editor.schema.blockSpecs[parentBlockType as keyof BSchema];
  const isPurelyInsideCodeBlock =
    $from.sameParent($to) && parentBlockSpec?.implementation.meta.code === true;

  const markdown = isPurelyInsideCodeBlock
    ? view.state.doc.textBetween($from.pos, $to.pos)
    : cleanHTMLToMarkdown(externalHTML);

  return { clipboardHTML, externalHTML, markdown };
}

const checkIfSelectionInNonEditableBlock = (
  view: EditorView,
  editor: BlockNoteEditor<any, any, any>,
) => {
  // Use ProseMirror's internal selection state to check for empty selection.
  // window.getSelection() returns null or a collapsed selection inside Shadow
  // DOM (Firefox, Safari, and Chromium edge cases), causing this guard to
  // misfire and silently skip clipboard writes. The ProseMirror selection is
  // always accurate regardless of DOM mode.
  if (getSelectionToCopy(view.state, editor).empty) {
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
                if (checkIfSelectionInNonEditableBlock(view, editor)) {
                  return true;
                }

                copyToClipboard(editor, view, event);
                // Prevent default PM handler to be called
                return true;
              },
              cut(view, event) {
                if (checkIfSelectionInNonEditableBlock(view, editor)) {
                  return true;
                }

                copyToClipboard(editor, view, event);
                if (view.editable) {
                  // Deletes the same range that was copied.
                  view.dispatch(
                    view.state.tr
                      .setSelection(getSelectionToCopy(view.state, editor))
                      .deleteSelection(),
                  );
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
