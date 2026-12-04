import { EMPTY_CELL_HEIGHT, EMPTY_CELL_WIDTH } from "@blocknote/core";
import {
  TableBehaviorExtension,
  TableHandlesExtension,
} from "@blocknote/core/extensions";
import {
  type MouseEvent as ReactMouseEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { useBlockNoteEditor } from "../../../hooks/useBlockNoteEditor.js";
import { useExtension } from "../../../hooks/useExtension.js";
import type { ExtendButtonProps } from "./ExtendButtonProps.js";

export function useEdgeResize({
  orientation,
  hideOtherElements,
}: ExtendButtonProps) {
  const editor = useBlockNoteEditor();
  const behavior = editor.getExtension(TableBehaviorExtension);
  const handles = useExtension(TableHandlesExtension);
  const axis = orientation === "addOrRemoveColumns" ? "column" : "row";
  const [resizing, setResizing] = useState(false);
  const active = useRef<AbortController>(undefined);
  const press = useRef<ReturnType<typeof handles.getEdgeTarget>>(undefined);

  useEffect(() => () => active.current?.abort(), [handles, axis]);

  function onMouseDown(event: ReactMouseEvent) {
    if (event.button !== 0 || active.current) {
      return;
    }
    press.current = undefined;
    const target = handles.startEdgeResize(axis);
    if (!target) {
      return;
    }
    const { body, controller, resize } = target;
    const signal = controller.signal;
    active.current = controller;
    press.current = target;
    event.preventDefault();

    const listenerWindow = body.ownerDocument.defaultView!;
    const rtl = listenerWindow.getComputedStyle(body).direction === "rtl";
    const start = axis === "column" ? event.clientX : event.clientY;
    let appliedDelta = 0;
    let released = false;

    signal.addEventListener(
      "abort",
      () => {
        active.current = undefined;
        if (!released) {
          press.current = undefined;
        }
        setResizing(false);
        hideOtherElements(false);
      },
      { once: true },
    );

    hideOtherElements(true);
    setResizing(true);
    listenerWindow.addEventListener(
      "mousemove",
      (event) => {
        if (!body.isConnected) {
          controller.abort();
          return;
        }
        press.current = undefined;
        const movement =
          axis === "row"
            ? (event.clientY - start) / EMPTY_CELL_HEIGHT
            : ((event.clientX - start) * (rtl ? -1 : 1)) / EMPTY_CELL_WIDTH;
        const delta = Math.round(movement) - appliedDelta;
        if (delta && resize(delta)) {
          appliedDelta += delta;
        }
      },
      { signal },
    );
    // Release the hover pin before Core handles mouseup.
    listenerWindow.addEventListener(
      "mouseup",
      () => {
        released = true;
        controller.abort();
      },
      { signal, capture: true },
    );
    listenerWindow.addEventListener("blur", () => controller.abort(), {
      signal,
    });
    listenerWindow.addEventListener(
      "keydown",
      (event) => {
        if (event.key === "Escape") {
          controller.abort();
        }
      },
      { signal },
    );
  }

  function onClick(event: ReactMouseEvent) {
    const target =
      event.detail === 0 ? handles.getEdgeTarget(axis) : press.current;
    press.current = undefined;
    if (target?.body.isConnected) {
      behavior?.resizeTableEdge(target.id, axis, 1);
    }
  }

  return { axis, resizing, onMouseDown, onClick };
}
