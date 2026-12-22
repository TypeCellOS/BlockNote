import {
  BlockSchema,
  DefaultInlineContentSchema,
  DefaultStyleSchema,
  getNodeById,
  InlineContentSchema,
  StyleSchema,
} from "@blocknote/core";
import { TableHandlesExtension } from "@blocknote/core/extensions";
import { FC, useCallback, useMemo } from "react";

import { autoUpdate, offset, ReferenceElement, size } from "@floating-ui/react";
import { useBlockNoteEditor } from "../../hooks/useBlockNoteEditor.js";
import { useEditorDirection } from "../../hooks/useEditorDirection.js";
import { tableHandleSide } from "./hooks/tableHandlePlacement.js";
import { useExtensionState } from "../../hooks/useExtension.js";
import { useTableReorderState } from "./hooks/useTableReorderState.js";
import { PortalElementOverride } from "../../editor/PortalElementOverride.js";
import { FloatingUIOptions } from "../Popovers/FloatingUIOptions.js";
import {
  GenericPopover,
  GenericPopoverReference,
} from "../Popovers/GenericPopover.js";
import { ExtendButton } from "./ExtendButton/ExtendButton.js";
import { ExtendButtonProps } from "./ExtendButton/ExtendButtonProps.js";
import { TableCellButton } from "./TableCellButton.js";
import { TableCellButtonProps } from "./TableCellButtonProps.js";
import { TableHandle } from "./TableHandle.js";
import { TableHandleProps } from "./TableHandleProps.js";

export const TableHandlesController = <
  I extends InlineContentSchema = DefaultInlineContentSchema,
  S extends StyleSchema = DefaultStyleSchema,
>(props: {
  tableCellHandle?: FC<TableCellButtonProps>;
  tableHandle?: FC<TableHandleProps>;
  extendButton?: FC<ExtendButtonProps>;
  /**
   * Override the DOM node this floating element portals into. Falls back to
   * the ambient portal element (the element wrapping the editor by default)
   * when omitted.
   */
  portalElement?: HTMLElement;
}) => {
  const editor = useBlockNoteEditor<BlockSchema, I, S>();
  const direction = useEditorDirection();

  const state = useExtensionState(TableHandlesExtension);
  const drag = useTableReorderState();
  const onlyHandle =
    drag?.axis ?? (state?.kind === "menu" ? state.activeMenu : undefined);
  const resizeAxis = state?.kind === "resize" ? state.axis : undefined;
  const blockId = drag?.blockId ?? state?.blockId;
  const cell =
    drag?.anchorCell ?? (state?.kind !== "resize" ? state?.cell : undefined);
  const rowIndex = cell?.row;
  const colIndex = cell?.col;
  const showRow = !!cell && (!onlyHandle || onlyHandle === "row");
  const showColumn = !!cell && (!onlyHandle || onlyHandle === "column");
  const showCell = !!cell && (!onlyHandle || onlyHandle === "cell");
  const showRowEdge =
    !drag &&
    (resizeAxis === "row" || (state?.kind === "hover" && state.edges.row));
  const showColumnEdge =
    !drag &&
    (resizeAxis === "column" ||
      (state?.kind === "hover" && state.edges.column));
  const doc = editor.transact((tr) => tr.doc);

  const references = useMemo<{
    tableReference?: GenericPopoverReference;
    cellReference?: GenericPopoverReference;
    rowReference?: GenericPopoverReference;
    columnReference?: GenericPopoverReference;
  }>(() => {
    const references: {
      tableReference?: GenericPopoverReference;
      cellReference?: GenericPopoverReference;
      rowReference?: GenericPopoverReference;
      columnReference?: GenericPopoverReference;
    } = {};

    if (blockId === undefined) {
      return {};
    }

    // TODO use the location API for this
    const nodePosInfo = getNodeById(blockId, doc);
    if (!nodePosInfo) {
      return {};
    }

    const tableBeforePos = nodePosInfo.posBeforeNode + 1;

    const tableFrame = editor.prosemirrorView.nodeDOM(tableBeforePos);
    const tableElement =
      tableFrame instanceof Element
        ? tableFrame.querySelector(
            ":scope > .tableWrapper > .tableWrapper-inner > table > tbody",
          )
        : null;
    if (!tableElement) {
      return {};
    }

    references.tableReference = { element: tableElement };

    if (rowIndex === undefined || colIndex === undefined) {
      return references;
    }

    const rowBeforePos = doc.resolve(tableBeforePos + 1).posAtIndex(rowIndex);
    const cellBeforePos = doc.resolve(rowBeforePos + 1).posAtIndex(colIndex);

    const cellElement = editor.prosemirrorView.nodeDOM(cellBeforePos);
    if (!(cellElement instanceof Element)) {
      return {};
    }

    references.cellReference = { element: cellElement };
    references.rowReference = {
      element: tableElement,
      getBoundingClientRect: () => {
        const tableBoundingRect = tableElement.getBoundingClientRect();
        const cellBoundingRect = cellElement.getBoundingClientRect();

        return new DOMRect(
          tableBoundingRect.x,
          drag?.axis === "row"
            ? drag.mousePos - cellBoundingRect.height / 2
            : cellBoundingRect.y,
          tableBoundingRect.width,
          cellBoundingRect.height,
        );
      },
    };
    references.columnReference = {
      element: tableElement,
      getBoundingClientRect: () => {
        const tableBoundingRect = tableElement.getBoundingClientRect();
        const cellBoundingRect = cellElement.getBoundingClientRect();

        return new DOMRect(
          drag?.axis === "column"
            ? drag.mousePos - cellBoundingRect.width / 2
            : cellBoundingRect.x,
          tableBoundingRect.y,
          cellBoundingRect.width,
          tableBoundingRect.height,
        );
      },
    };

    return references;
  }, [editor, doc, blockId, rowIndex, colIndex, drag]);

  // Hides the table handles on ancestor scroll so they don't overflow
  // outside the editor's scroll container.
  const whileElementsMounted = useCallback(
    (
      reference: ReferenceElement,
      floating: HTMLElement,
      _update: () => void,
    ) => {
      let initialized = false;
      return autoUpdate(
        reference,
        floating,
        () => {
          if (!initialized) {
            initialized = true;
            return;
          }
          editor.getExtension(TableHandlesExtension)?.dismissHandles();
        },
        {
          ancestorScroll: true,
          ancestorResize: false,
          elementResize: false,
          layoutShift: false,
        },
      );
    },
    [editor],
  );

  const floatingUIOptions = useMemo<
    | {
        rowTableHandle: FloatingUIOptions;
        columnTableHandle: FloatingUIOptions;
        tableCellHandle: FloatingUIOptions;
        extendRowsButton: FloatingUIOptions;
        extendColumnsButton: FloatingUIOptions;
      }
    | undefined
  >(
    () =>
      blockId !== undefined
        ? {
            rowTableHandle: {
              useFloatingOptions: {
                open: showRow,
                placement: tableHandleSide(direction, "start"),
                middleware: [offset(-10)],
                whileElementsMounted,
              },
              focusManagerProps: {
                disabled: true,
              },
              elementProps: {
                style: {
                  zIndex: 10,
                },
              },
            },
            columnTableHandle: {
              useFloatingOptions: {
                open: showColumn,
                placement: "top",
                middleware: [offset(-12)],
                whileElementsMounted,
              },
              focusManagerProps: {
                disabled: true,
              },
              elementProps: {
                style: {
                  zIndex: 10,
                },
              },
            },
            tableCellHandle: {
              useFloatingOptions: {
                open: showCell,
                placement: "top-end",
                middleware: [offset({ mainAxis: -15, crossAxis: -1 })],
                whileElementsMounted,
              },
              focusManagerProps: {
                disabled: true,
              },
              elementProps: {
                style: {
                  zIndex: 10,
                },
              },
            },
            extendRowsButton: {
              useFloatingOptions: {
                open: showRowEdge,
                placement: "bottom",
                whileElementsMounted,
                middleware: [
                  size({
                    apply({ rects, elements }) {
                      Object.assign(elements.floating.style, {
                        width: `${rects.reference.width}px`,
                      });
                    },
                  }),
                ],
              },
              focusManagerProps: {
                disabled: true,
              },
              elementProps: {
                style: {
                  zIndex: 10,
                },
              },
            },
            extendColumnsButton: {
              useFloatingOptions: {
                open: showColumnEdge,
                placement: tableHandleSide(direction, "end"),
                whileElementsMounted,
                middleware: [
                  size({
                    apply({ rects, elements }) {
                      Object.assign(elements.floating.style, {
                        height: `${rects.reference.height}px`,
                      });
                    },
                  }),
                ],
              },
              focusManagerProps: {
                disabled: true,
              },
              elementProps: {
                style: {
                  zIndex: 10,
                },
              },
            },
          }
        : undefined,
    [
      direction,
      whileElementsMounted,
      blockId,
      showRow,
      showColumn,
      showCell,
      showRowEdge,
      showColumnEdge,
    ],
  );

  if (blockId === undefined || !editor.isEditable) {
    return null;
  }

  const TableHandleComponent = props.tableHandle || TableHandle;
  const ExtendButtonComponent = props.extendButton || ExtendButton;
  const TableCellHandleComponent = props.tableCellHandle || TableCellButton;

  return (
    <PortalElementOverride target={props.portalElement}>
      <GenericPopover
        reference={references?.rowReference}
        {...floatingUIOptions?.rowTableHandle}
      >
        {showRow && <TableHandleComponent orientation="row" />}
      </GenericPopover>
      <GenericPopover
        reference={references?.columnReference}
        {...floatingUIOptions?.columnTableHandle}
      >
        {showColumn && <TableHandleComponent orientation="column" />}
      </GenericPopover>
      <GenericPopover
        reference={references?.cellReference}
        {...floatingUIOptions?.tableCellHandle}
      >
        {showCell && <TableCellHandleComponent />}
      </GenericPopover>
      <GenericPopover
        reference={references?.tableReference}
        {...floatingUIOptions?.extendRowsButton}
      >
        {showRowEdge && (
          <ExtendButtonComponent
            orientation="addOrRemoveRows"
            resizing={resizeAxis === "row"}
          />
        )}
      </GenericPopover>
      <GenericPopover
        reference={references?.tableReference}
        {...floatingUIOptions?.extendColumnsButton}
      >
        {showColumnEdge && (
          <ExtendButtonComponent
            orientation="addOrRemoveColumns"
            resizing={resizeAxis === "column"}
          />
        )}
      </GenericPopover>
    </PortalElementOverride>
  );
};
