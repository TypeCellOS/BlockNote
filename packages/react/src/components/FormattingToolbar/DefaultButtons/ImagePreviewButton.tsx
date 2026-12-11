import { isNodeSelection } from "@tiptap/core";
import { type MouseEvent, useRef, useState } from "react";
import {
  RiCloseLine,
  RiFullscreenLine,
  RiZoomInLine,
  RiZoomOutLine,
} from "react-icons/ri";
import { useResolveUrl } from "../../../blocks/File/useResolveUrl.js";
import {
  PortalElementAnchor,
  PortalElementOverride,
  useRootPortalElement,
} from "../../../editor/PortalElementOverride.js";
import { useComponentsContext } from "../../../editor/ComponentsContext.js";
import { useBlockNoteEditor } from "../../../hooks/useBlockNoteEditor.js";
import { useEditorDOMElement } from "../../../hooks/useEditorDomElement.js";
import { useEditorState } from "../../../hooks/useEditorState.js";
import { useDictionary } from "../../../i18n/dictionary.js";
import { useIsomorphicLayoutEffect } from "../../../util/useIsomorphicLayoutEffect.js";

import { FileDownloadButton } from "./FileDownloadButton.js";

const MIN_ZOOM = 50;
const MAX_ZOOM = 300;

function ImagePreviewContent(props: {
  url: string;
  name: string;
  onClose: () => void;
}) {
  const { Toolbar } = useComponentsContext()!.Generic;
  const labels = useDictionary().formatting_toolbar.image_preview;
  const resolved = useResolveUrl(props.url);
  const src =
    resolved.loadingState === "loaded" ? resolved.downloadUrl : undefined;
  const [zoom, setZoom] = useState(100);
  const clickZoom = zoom >= 150 ? 100 : 150;

  const surface = useRef<HTMLButtonElement>(null);
  function stepZoom(next: number) {
    // At a limit the active zoom button becomes disabled and loses focus.
    if (next === MIN_ZOOM || next === MAX_ZOOM) {
      surface.current?.focus({ preventScroll: true });
    }
    setZoom(next);
  }

  function closeOnBackgroundClick(event: MouseEvent<HTMLDivElement>) {
    if (event.target === event.currentTarget) {
      props.onClose();
    }
  }

  return (
    <div
      role="presentation"
      className="bn-image-preview-content"
      onClick={closeOnBackgroundClick}
    >
      <div
        role="presentation"
        className="bn-image-preview-scroll"
        onClick={closeOnBackgroundClick}
      >
        <button
          type="button"
          ref={surface}
          className="bn-image-preview-surface"
          style={{ cursor: clickZoom < zoom ? "zoom-out" : "zoom-in" }}
          aria-label={clickZoom < zoom ? labels.zoom_out : labels.zoom_in}
          onClick={() => setZoom(clickZoom)}
          onKeyDown={(event) => {
            if (event.key === " ") {
              event.preventDefault();
              if (!event.repeat) {
                props.onClose();
              }
            }
          }}
        >
          <img
            src={src}
            alt={props.name}
            draggable={false}
            style={{ zoom: zoom / 100 }}
          />
        </button>
      </div>
      <PortalElementAnchor>
        <Toolbar.Root
          className="bn-toolbar bn-image-preview-controls"
          aria-label={labels.open}
          trapFocus={false}
        >
          <Toolbar.Button
            label={labels.zoom_out}
            mainTooltip={labels.zoom_out}
            icon={<RiZoomOutLine />}
            isDisabled={zoom === MIN_ZOOM}
            onClick={() => stepZoom(zoom - 50)}
          />
          <output>{zoom}%</output>
          <Toolbar.Button
            label={labels.zoom_in}
            mainTooltip={labels.zoom_in}
            icon={<RiZoomInLine />}
            isDisabled={zoom === MAX_ZOOM}
            onClick={() => stepZoom(zoom + 50)}
          />
          <FileDownloadButton file={{ type: "image", downloadUrl: src }} />
          <Toolbar.Button
            label={labels.close}
            mainTooltip={labels.close}
            icon={<RiCloseLine />}
            onClick={props.onClose}
          />
        </Toolbar.Root>
      </PortalElementAnchor>
    </div>
  );
}

export function ImagePreviewButton() {
  const editor = useBlockNoteEditor();
  const dom = useEditorDOMElement(editor);
  const modalTarget = useRootPortalElement();
  const image = useEditorState({
    editor,
    selector: ({ editor }) => {
      const { selection } = editor.prosemirrorState;
      if (!isNodeSelection(selection) || selection.node.type.name !== "image") {
        return undefined;
      }
      const { url, name } = selection.node.attrs;
      return typeof url === "string" && url.trim() && typeof name === "string"
        ? { url, name }
        : undefined;
    },
  });
  const Components = useComponentsContext()!;
  const label = useDictionary().formatting_toolbar.image_preview.open;
  const [preview, setPreview] = useState<typeof image>();

  useIsomorphicLayoutEffect(() => {
    if (!dom || !image) {
      return undefined;
    }

    // A selected image leaves focus on the editor. Handle its shortcut
    // before ProseMirror consumes printable keys for node selections.
    function onKeyDown(event: KeyboardEvent) {
      if (
        event.target === dom &&
        event.key === " " &&
        !event.defaultPrevented &&
        !event.isComposing &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.shiftKey
      ) {
        event.preventDefault();
        if (!event.repeat) {
          setPreview((open) => (open ? undefined : image));
        }
      }
    }
    dom.addEventListener("keydown", onKeyDown, true);
    return () => dom.removeEventListener("keydown", onKeyDown, true);
  }, [dom, image]);

  function closePreview() {
    setPreview(undefined);
    editor.focus();
  }
  return (
    <>
      {image && (
        <Components.FormattingToolbar.Button
          className="bn-toolbar-button"
          label={label}
          mainTooltip={label}
          icon={<RiFullscreenLine />}
          onClick={() => setPreview(image)}
        />
      )}
      {preview && modalTarget && (
        <PortalElementOverride target={modalTarget}>
          <Components.Generic.Modal.Root
            fullScreen
            className="bn-image-preview-modal"
            label={label}
            onClose={closePreview}
          >
            <ImagePreviewContent {...preview} onClose={closePreview} />
          </Components.Generic.Modal.Root>
        </PortalElementOverride>
      )}
    </>
  );
}
