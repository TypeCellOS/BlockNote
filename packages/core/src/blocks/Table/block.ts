import { Node, mergeAttributes } from "@tiptap/core";
import { DOMParser, Fragment, Node as PMNode, Schema } from "prosemirror-model";
import { CellSelection, findTable, TableView } from "prosemirror-tables";
import { NodeView } from "prosemirror-view";

import { blockToNode } from "../../api/nodeConversions/blockToNode.js";
import { createExtension } from "../../editor/BlockNoteExtension.js";
import { detachedDoc } from "../../util/detachedDoc.js";
import {
  applyDataAttributes,
  BlockConfig,
  createBlockSpecFromTiptapNode,
  TableContent,
} from "../../schema/index.js";
import { mergeCSSClasses } from "../../util/browser.js";
import { suggestionMarks } from "../../pm-nodes/suggestionMarks.js";
import { createDefaultBlockDOMOutputSpec } from "../defaultBlockHelpers.js";
import { defaultProps } from "../defaultProps.js";
import { TableBehaviorExtension } from "./TableBehaviorExtension.js";
import { EMPTY_CELL_WIDTH, TableExtension } from "./TableExtension.js";

export const tablePropSchema = {
  textColor: defaultProps.textColor,
};

/**
 * Reads HTML cell spans, keeping rowspans within the containing row group.
 */
function parseTableSpan(
  element: HTMLElement,
  attribute: "colspan" | "rowspan",
): number {
  const raw = element.getAttribute(attribute) ?? "";
  const parsed = /^[0-9]+$/.test(raw) ? Number(raw) : 1;
  const value = Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 1;
  if (attribute === "colspan") {
    // HTML caps colspans at 1000; bound allocation before building a TableMap.
    return Math.min(value, 1000);
  }

  const row = element.closest("tr");
  const group = row?.parentElement;
  if (!row || !group) {
    return 1;
  }
  const rows = Array.from(group.children).filter(
    (child) => child.tagName === "TR",
  );
  return Math.min(value, rows.length - rows.indexOf(row));
}

const TiptapTableHeader = Node.create<{
  HTMLAttributes: Record<string, any>;
}>({
  name: "tableHeader",

  addOptions() {
    return {
      HTMLAttributes: {},
    };
  },

  /**
   * We allow table headers and cells to have multiple tableContent nodes because
   * when merging cells, prosemirror-tables will concat the contents of the cells naively.
   * This would cause that content to overflow into other cells when prosemirror tries to enforce the cell structure.
   *
   * So, we manually fix this up when reading back in the `nodeToBlock` and only ever place a single tableContent back into the cell.
   */
  content: "tableContent+",

  marks() {
    return suggestionMarks(this.editor);
  },

  addAttributes() {
    return {
      colspan: {
        default: 1,
        parseHTML: (element) => parseTableSpan(element, "colspan"),
      },
      rowspan: {
        default: 1,
        parseHTML: (element) => parseTableSpan(element, "rowspan"),
      },
      colwidth: {
        default: null,
        parseHTML: (element) => {
          const colwidth = element.getAttribute("colwidth");
          const value = colwidth
            ? colwidth
                .split(",")
                .slice(0, parseTableSpan(element, "colspan"))
                .map((width) => parseInt(width, 10))
            : null;

          return value;
        },
      },
    };
  },

  tableRole: "header_cell",

  isolating: true,

  parseHTML() {
    return [
      {
        tag: "th",
        // A cell can contain multiple paragraphs. Flatten their inline content
        // when importing into a simple table.
        getContent: (node, schema) =>
          parseTableContent(node as HTMLElement, schema),
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "th",
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes),
      0,
    ];
  },
});

const TiptapTableCell = Node.create<{
  HTMLAttributes: Record<string, any>;
}>({
  name: "tableCell",

  addOptions() {
    return {
      HTMLAttributes: {},
    };
  },

  content: "tableContent+",

  marks() {
    return suggestionMarks(this.editor);
  },

  addAttributes() {
    return {
      colspan: {
        default: 1,
        parseHTML: (element) => parseTableSpan(element, "colspan"),
      },
      rowspan: {
        default: 1,
        parseHTML: (element) => parseTableSpan(element, "rowspan"),
      },
      colwidth: {
        default: null,
        parseHTML: (element) => {
          const colwidth = element.getAttribute("colwidth");
          const value = colwidth
            ? colwidth
                .split(",")
                .slice(0, parseTableSpan(element, "colspan"))
                .map((width) => parseInt(width, 10))
            : null;

          return value;
        },
      },
    };
  },

  tableRole: "cell",

  isolating: true,

  parseHTML() {
    return [
      {
        tag: "td",
        // A cell can contain multiple paragraphs. Flatten their inline content
        // when importing into a simple table.
        getContent: (node, schema) =>
          parseTableContent(node as HTMLElement, schema),
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "td",
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes),
      0,
    ];
  },
});

/** @internal Shared view, structure, and HTML for both table roots. */
export const TableNode = Node.create({
  name: "table",
  content: "tableRow+",
  group: "blockContent",
  tableRole: "table",

  marks() {
    return suggestionMarks(this.editor);
  },
  isolating: true,

  // This node view is needed for the `columnResizing` plugin. By default, the
  // plugin adds its own node view, which overrides how the node is rendered vs
  // `renderHTML`. This means that the wrapping `blockContent` HTML element is
  // no longer rendered. The `columnResizing` plugin uses the `TableView` as its
  // default node view. `BlockNoteTableView` extends it by wrapping it in a
  // `blockContent` element, so the DOM structure is consistent with other block
  // types.
  addNodeView() {
    const tableType = this.name;
    return ({ node, HTMLAttributes }) => {
      class BlockNoteTableView extends TableView {
        constructor(
          public node: PMNode,
          public cellMinWidth: number,
          public blockContentHTMLAttributes: Record<string, string>,
        ) {
          super(node, cellMinWidth);

          const blockContent = document.createElement("div");
          blockContent.className = mergeCSSClasses(
            "bn-block-content",
            blockContentHTMLAttributes.class,
          );
          blockContent.setAttribute("data-content-type", tableType);
          for (const [attribute, value] of Object.entries(
            blockContentHTMLAttributes,
          )) {
            if (attribute !== "class") {
              blockContent.setAttribute(attribute, value);
            }
          }

          const tableWrapper = this.dom;

          const tableWrapperInner = document.createElement("div");
          tableWrapperInner.className = "tableWrapper-inner";
          tableWrapperInner.appendChild(tableWrapper.firstChild!);

          tableWrapper.appendChild(tableWrapperInner);

          blockContent.appendChild(tableWrapper);
          const floatingContainer = document.createElement("div");
          floatingContainer.className = "table-widgets-container";
          floatingContainer.style.position = "relative";
          tableWrapper.appendChild(floatingContainer);

          this.dom = blockContent;
        }

        ignoreMutation(record: MutationRecord): boolean {
          return (
            !(record.target as HTMLElement).closest(".tableWrapper-inner") ||
            super.ignoreMutation(record)
          );
        }

        // `TableView` implements its own `update` method, as the view needs to
        // be persisted across updates for column resizing to work properly.
        // However, it doesn't do anything else, so we have to re-apply the
        // HTML attributes from props manually. This isn't an issue for node
        // views created e.g. by custom blocks, as those aren't persisted
        // across updates (they are reinstantiated each time), and so
        // `HTMLAttributes` is always up-to-date for those.
        update(updatedNode: PMNode): boolean {
          if (!super.update(updatedNode)) {
            return false;
          }

          applyDataAttributes(this.dom, updatedNode.attrs, tablePropSchema);

          return true;
        }
      }

      return new BlockNoteTableView(node, EMPTY_CELL_WIDTH, {
        ...(this.options.domAttributes?.blockContent || {}),
        ...HTMLAttributes,
      }) as NodeView; // needs cast, tiptap types (wrongly) doesn't support return tableview here
    };
  },
  parseHTML() {
    return [
      {
        tag: "table",
        priority: 60,
        getAttrs: (element) =>
          getOriginalTableType(element) === this.name ? null : false,
      },
      // If the marker has no matching rule, prefer the installed simple table.
      { tag: "table", priority: this.name === "table" ? 51 : 50 },
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    const domOutputSpec = createDefaultBlockDOMOutputSpec(
      this.name,
      "table",
      {
        ...(this.options.domAttributes?.blockContent || {}),
        ...HTMLAttributes,
      },
      this.options.domAttributes?.inlineContent || {},
    );
    domOutputSpec.contentDOM.setAttribute("data-content-type", this.name);

    // Need to manually add colgroup element
    const colGroup = document.createElement("colgroup");
    for (const tableCell of node.children[0].children) {
      const colWidths: null | (number | undefined)[] =
        tableCell.attrs["colwidth"];

      if (colWidths) {
        for (const colWidth of tableCell.attrs["colwidth"]) {
          const col = document.createElement("col");
          if (colWidth) {
            col.style = `width: ${colWidth}px`;
          }

          colGroup.appendChild(col);
        }
      } else {
        // A cell without widths has one `<col>` for each column in its span.
        for (let i = 0; i < tableCell.attrs["colspan"]; i++) {
          colGroup.appendChild(document.createElement("col"));
        }
      }
    }

    domOutputSpec.contentDOM.appendChild(colGroup);

    return domOutputSpec;
  },
});

function getOriginalTableType(table: HTMLElement | null) {
  const wrapper = table?.parentElement?.closest(
    ":not(table)[data-content-type]",
  );
  const type =
    table?.getAttribute("data-content-type") ??
    // A wrapper outside an enclosing table cannot mark a nested table.
    (wrapper?.closest("table") === table?.parentElement?.closest("table")
      ? wrapper?.getAttribute("data-content-type")
      : undefined);
  return type === "table" || type === "blockTable" ? type : undefined;
}

const TiptapTableParagraph = Node.create({
  name: "tableParagraph",
  group: "tableContent",
  content: "inline*",

  parseHTML() {
    return [
      {
        tag: "p",
        getAttrs: (element) => {
          if (typeof element === "string" || !element.textContent) {
            return false;
          }

          // A paragraph in a rich cell is an ordinary block.
          if (getOriginalTableType(element.closest("table")) !== "table") {
            return false;
          }

          const parent = element.parentElement;

          if (parent === null) {
            return false;
          }

          if (parent.tagName === "TD" || parent.tagName === "TH") {
            return {};
          }

          return false;
        },
        node: "tableParagraph",
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return ["p", HTMLAttributes, 0];
  },
});

/**
 * This extension allows you to create table rows.
 * @see https://www.tiptap.dev/api/nodes/table-row
 */
const TiptapTableRow = Node.create<{
  HTMLAttributes: Record<string, any>;
}>({
  name: "tableRow",

  addOptions() {
    return {
      HTMLAttributes: {},
    };
  },

  // A row is empty when all of its positions are covered by rowspans from the
  // rows above, e.g. after merging cells across every column. With `+`,
  // ProseMirror fills such rows with new cells, which breaks the table.
  content: "(tableCell | tableHeader)*",

  tableRole: "row",
  marks() {
    return suggestionMarks(this.editor);
  },
  parseHTML() {
    return [{ tag: "tr" }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "tr",
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes),
      0,
    ];
  },
});

function parseTableContent(node: HTMLElement, schema: Schema) {
  const parser = DOMParser.fromSchema(schema);
  const originalType = getOriginalTableType(node.closest("table"));
  const targetType =
    originalType && schema.nodes[originalType]
      ? originalType
      : schema.nodes.table
        ? "table"
        : "blockTable";

  const preserveBlocks =
    targetType === "blockTable" && originalType !== "table";
  let content = node;
  const style = node.getAttribute("style");
  if (targetType === "blockTable" && style) {
    // Let the ordinary parser apply cell styles to descendants without
    // triggering the td/th parse rule again.
    const doc = detachedDoc();
    content = doc.createElement("div");
    const styled = content.appendChild(doc.createElement("div"));
    styled.setAttribute("style", style);
    styled.append(
      ...Array.from(node.childNodes, (child) => doc.importNode(child, true)),
    );
  }
  const parsedContent = parser.parse(content, {
    topNode: schema.nodes.blockGroup.create(),
    // Let empty cells reach the table-specific handling below.
    topMatch:
      schema.nodes.blockGroup.contentMatch.matchType(
        schema.nodes.blockContainer,
      ) ?? undefined,
  });
  if (preserveBlocks) {
    const blocks = parsedContent.childCount
      ? parsedContent.content
      : blockToNode({ type: "paragraph" }, schema);
    return Fragment.from(
      schema.nodes.blockTableCellContent.createChecked(null, blocks),
    );
  }

  // A simple cell can only hold inline content. Reuse that projection when
  // importing a marked simple cell as one ordinary paragraph in a rich cell.
  const extractedContent: PMNode[] = [];
  parsedContent.content.descendants((child) => {
    if (child.isInline) {
      extractedContent.push(child);
      return false;
    }

    return undefined;
  });

  const inline = Fragment.fromArray(extractedContent);
  if (targetType === "blockTable") {
    const block = schema.nodes.blockContainer.create(
      null,
      schema.nodes.paragraph.create(null, inline),
    );
    return Fragment.from(
      schema.nodes.blockTableCellContent.createChecked(null, block),
    );
  }
  // Let the cell parser wrap the inline nodes so it can also apply marks
  // from the cell itself, such as a spreadsheet cell's font weight.
  return inline;
}

export type TableBlockConfig = BlockConfig<
  "table",
  {
    textColor: {
      default: "default";
    };
  },
  "table"
>;

/** @internal Both table specs use the same key to register the shared nodes and plugins once. */
const tableExtensions = createExtension(({ editor }) => {
  const hasSimpleTable = "table" in editor.schema.blockSpecs;
  const hasBlockTable = "blockTable" in editor.schema.blockSpecs;
  const content = hasSimpleTable
    ? hasBlockTable
      ? "(tableContent+ | blockTableCellContent+)"
      : "tableContent+"
    : "blockTableCellContent+";

  return {
    key: "table-extensions",
    blockNoteExtensions: [TableBehaviorExtension()],
    tiptapExtensions: [
      TableExtension,
      ...(hasSimpleTable ? [TiptapTableParagraph] : []),
      TiptapTableHeader.extend({ content }),
      TiptapTableCell.extend({ content }),
      TiptapTableRow,
    ],
  };
});

export default tableExtensions;

export const createTableBlockSpec = () =>
  createBlockSpecFromTiptapNode(
    {
      node: TableNode,
      type: "table",
      content: "table",
    },
    tablePropSchema,
    [
      tableExtensions(),
      // Extension for keyboard shortcut which deletes the table if it's empty
      // and all cells are selected. Uses a separate extension as it needs
      // priority over keyboard handlers in the `TableExtension`'s
      // `tableEditing` plugin.
      createExtension({
        key: "table-keyboard-delete",
        keyboardShortcuts: {
          Backspace: ({ editor }) => {
            const { selection } = editor.prosemirrorState;
            if (
              !(selection instanceof CellSelection) ||
              findTable(selection.$anchorCell)?.node.type.name !== "table"
            ) {
              return false;
            }

            const block = editor.getTextCursorPosition().block;
            const content = block.content as TableContent<any, any>;

            let numCells = 0;
            for (const row of content.rows) {
              for (const cell of row.cells) {
                // Returns `false` if any cell isn't empty.
                if (
                  ("type" in cell && cell.content.length > 0) ||
                  (!("type" in cell) && cell.length > 0)
                ) {
                  return false;
                }

                numCells++;
              }
            }

            // Need to use ProseMirror API to check number of selected cells.
            let selectionNumCells = 0;
            selection.forEachCell(() => {
              selectionNumCells++;
            });

            if (selectionNumCells < numCells) {
              return false;
            }

            editor.transact(() => {
              const selectionBlock =
                editor.getPrevBlock(block) || editor.getNextBlock(block);
              if (selectionBlock) {
                editor.setTextCursorPosition(block);
              }

              editor.removeBlocks([block]);
            });

            return true;
          },
        },
      }),
    ],
  );

// We need to declare this here because we aren't using the table extensions from tiptap, so the types are not automatically inferred.
declare module "@tiptap/core" {
  interface NodeConfig {
    tableRole?: string;
  }
}
