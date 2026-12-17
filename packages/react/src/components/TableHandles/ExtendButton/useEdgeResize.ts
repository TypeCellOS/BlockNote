import { EMPTY_CELL_HEIGHT, EMPTY_CELL_WIDTH } from "@blocknote/core";
import {
  TableBehaviorExtension,
  TableHandlesExtension,
} from "@blocknote/core/extensions";
import { type MouseEvent as ReactMouseEvent, useEffect, useRef } from "react";
import { useBlockNoteEditor } from "../../../hooks/useBlockNoteEditor.js";
import { useExtension } from "../../../hooks/useExtension.js";
import type { ExtendButtonProps } from "./ExtendButtonProps.js";

export function useEdgeResize(props: ExtendButtonProps) {
  const handles = useExtension(TableHandlesExtension);
  const editor = useBlockNoteEditor();
  const behavior = editor.getExtension(TableBehaviorExtension);
  const axis = props.orientation === "addOrRemoveColumns" ? "column" : "row";
  const active = useRef<ReturnType<typeof handles.pinEdgeResize>>(undefined);
  const press = useRef<ReturnType<typeof handles.getEdgeResize>>(undefined);

  useEffect(() => () => active.current?.release(), [handles, axis]);

  function onMouseDown(event: ReactMouseEvent) {
    if (event.button !== 0 || active.current || !behavior) {
      return;
    }
    press.current = undefined;
    const clickResize = handles.getEdgeResize(axis);
    const pin = clickResize && handles.pinEdgeResize(axis);
    if (!pin || pin.signal.aborted) {
      return;
    }
    active.current = pin;
    event.preventDefault();

    const listenerWindow = event.currentTarget.ownerDocument.defaultView!;
    const direction = handles.getTableDirection(pin.blockId);
    const start = axis === "column" ? event.clientX : event.clientY;
    const initialExtent = pin.getExtent();
    if (initialExtent === undefined) {
      pin.release();
      return;
    }
    let appliedDelta = 0;
    let moved = false;

    pin.signal.addEventListener(
      "abort",
      () => {
        active.current = undefined;
      },
      { once: true },
    );

    listenerWindow.addEventListener(
      "mousemove",
      (event) => {
        moved = true;
        const movement =
          axis === "row"
            ? (event.clientY - start) / EMPTY_CELL_HEIGHT
            : ((event.clientX - start) * (direction === "rtl" ? -1 : 1)) /
              EMPTY_CELL_WIDTH;
        const delta = Math.round(movement) - appliedDelta;
        if (!delta) {
          return;
        }
        // Another edit changed the edge. Reversing this drag could now remove
        // a row or column the gesture did not create.
        if (pin.getExtent() !== initialExtent + appliedDelta) {
          pin.release();
          return;
        }
        if (
          behavior.resizeTableEdge(pin.blockId, axis, delta) &&
          pin.getExtent() === initialExtent + appliedDelta + delta
        ) {
          appliedDelta += delta;
        }
      },
      { signal: pin.signal },
    );
    // Release the hover pin before Core handles mouseup.
    listenerWindow.addEventListener(
      "mouseup",
      () => {
        if (!moved) {
          press.current = clickResize;
        }
        pin.release();
      },
      { signal: pin.signal, capture: true },
    );
    listenerWindow.addEventListener("blur", pin.release, {
      signal: pin.signal,
    });
    listenerWindow.addEventListener(
      "keydown",
      (event) => {
        if (event.key === "Escape") {
          pin.release();
        }
      },
      { signal: pin.signal },
    );
  }

  function onClick(event: ReactMouseEvent) {
    const resize =
      event.detail === 0 ? handles.getEdgeResize(axis) : press.current;
    press.current = undefined;
    resize?.(1);
  }

  return { axis, onMouseDown, onClick };
}
