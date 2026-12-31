/* eslint-disable react/refs -- This render-phase cache commits preview errors without a stale-preview frame on popup close. */
import {
  BlockNoteEditor,
  sourcePreviewClassName,
  sourcePreviewContainerClassName,
} from "@blocknote/core";
import {
  autoUpdate,
  flip,
  hide,
  offset,
  type ReferenceType,
  shift,
  useFloating,
} from "@floating-ui/react";
import {
  MouseEvent,
  ReactNode,
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
} from "react";
import { MdKeyboardReturn } from "react-icons/md";

import { PreviewPlaceholder } from "./PreviewPlaceholder.js";
import { SourcePreviewPopup } from "./SourcePreviewPopup.js";

// Don't portal editable source (e.g. inline math) to a `portalElements` target.
// ProseMirror needs it in the editor's DOM to track the caret and selection.
// A manual popover escapes table clipping while preserving shadow-root styles.
// Only set the attribute while open: closed sources still need a caret.
function positionInlinePopup(
  anchor: ReferenceType,
  popup: HTMLElement,
  update: () => void,
) {
  if (popup.isConnected && typeof popup.showPopover === "function") {
    popup.popover = "manual";
    popup.showPopover();
    // A canceled beforetoggle would otherwise leave the source display:none.
    if (!popup.matches(":popover-open")) {
      popup.removeAttribute("popover");
    }
  }
  const cleanup = autoUpdate(anchor, popup, update);
  return () => {
    cleanup();
    popup.removeAttribute("popover");
  };
}

/**
 * Props shared by {@link SourceBlockWithPreview} and
 * {@link SourceInlineContentWithPreview}.
 */
export type SourceWithPreviewProps = {
  /**
   * Ref for the element holding the editable source content.
   */
  contentRef: (node: HTMLElement | null) => void;
  /**
   * The source as plain text. When empty, an "add source" button is shown in
   * place of the preview.
   */
  source: string;
  /**
   * The rendered preview (e.g. a formula or diagram). When the current source
   * has an error, pass the last successfully rendered preview so it stays up
   * while the user edits, or `undefined` when there is none - the error state
   * is shown in its place. The last-good preview only stays up within the
   * editing session that introduced the error: once the popup closes on an
   * erroneous source, the error state shows until the source renders
   * successfully again.
   */
  preview?: ReactNode;
  /**
   * Error from rendering the preview, shown below the source in the popup.
   * Accepts arbitrary elements, so actions (e.g. a button that fixes the
   * source) can be rendered alongside the error message.
   */
  error?: ReactNode;
  /**
   * Shown in place of the preview when the source is empty. A string sets
   * the text of the default "add source" button, while an element replaces
   * the button entirely. Defaults to the editor dictionary's
   * `code_block.add_source_button_text`.
   */
  emptySourcePlaceholder?: ReactNode;
  /**
   * Shown in place of the preview when the source has an error, unless
   * there's a last-good `preview` and the error hasn't been committed yet
   * (the popup hasn't closed since it appeared). A string sets the text of
   * the default compact error state, while an element replaces it entirely.
   * The full `error` is only shown in the popup while editing.
   */
  errorPreview?: ReactNode;
  /**
   * Placeholder shown in the source input popup while the source is empty
   * (e.g. "Enter a LaTeX equation").
   */
  sourcePlaceholder?: string;
};

/**
 * Renders a preview of source content (e.g. math or diagrams), with the
 * editable source in a popup driven by the given popup controller: decides
 * what shows in place of the preview (empty state, last-good preview, or
 * error state) and opens/closes the popup on clicks.
 * `SourceBlockWithPreview` and `SourceInlineContentWithPreview` are thin
 * per-kind wrappers around this, obtaining the popup controller from their
 * respective hooks.
 */
export const SourceWithPreview = (
  props: SourceWithPreviewProps & {
    editor: BlockNoteEditor<any, any, any>;
    popup: SourcePreviewPopup;
    /**
     * Renders with `span` wrappers for inline content.
     */
    inline?: boolean;
    /**
     * Whether pressing Enter in the source popup does what the "OK" button
     * does (closing the popup). Shows the return-key icon on the "OK" button.
     */
    enterSubmits?: boolean;
  },
) => {
  const {
    editor,
    popup,
    inline,
    enterSubmits = true,
    contentRef,
    source,
    preview,
    error,
    emptySourcePlaceholder,
    errorPreview,
    sourcePlaceholder,
  } = props;

  // Clean up on ref detachment rather than returning a cleanup (React 18 support).
  const errorCleanupRef = useRef<(() => void) | undefined>(undefined);
  const errorRef = useCallback(
    (node: HTMLDivElement | null) => {
      errorCleanupRef.current?.();
      errorCleanupRef.current = undefined;
      if (!node || !popup.isOpen) {
        return;
      }
      const element = node;
      const document = element.ownerDocument;
      // These events target the document or the focused editor, not the error
      // element. Keep ProseMirror from reading a native selection inside the
      // non-editable error as a document selection or copying the source instead.
      function stopErrorSelectionEvent(event: Event) {
        const selection = document.getSelection();
        if (
          element.contains(selection?.anchorNode ?? null) &&
          element.contains(selection?.focusNode ?? null)
        ) {
          event.stopImmediatePropagation();
        }
      }
      const events = ["selectionchange", "copy", "cut", "paste", "keydown"];
      for (const event of events) {
        document.addEventListener(event, stopErrorSelectionEvent, true);
      }
      errorCleanupRef.current = () => {
        for (const event of events) {
          document.removeEventListener(event, stopErrorSelectionEvent, true);
        }
      };
    },
    [popup.isOpen],
  );

  // Whether the error has been "committed": shown while the popup was
  // closed. The last-good preview only stays up within the editing session
  // that introduced the error - once committed, the error state also shows
  // when the popup reopens, until the source renders successfully again.
  // Updated during render (rather than in an effect) so reopening doesn't
  // flash the stale preview for a frame first.
  const errorCommittedRef = useRef(false);
  if (error == null) {
    errorCommittedRef.current = false;
  } else if (!popup.isOpen) {
    errorCommittedRef.current = true;
  }

  // For both placeholder props, a string customizes the default element's
  // text while any other element replaces it entirely.
  const emptyState =
    emptySourcePlaceholder == null ||
    typeof emptySourcePlaceholder === "string" ? (
      <PreviewPlaceholder
        text={
          emptySourcePlaceholder ??
          editor.dictionary.code_block.add_source_button_text
        }
      />
    ) : (
      emptySourcePlaceholder
    );
  const errorState =
    errorPreview == null || typeof errorPreview === "string" ? (
      <PreviewPlaceholder error text={errorPreview ?? "Error"} />
    ) : (
      errorPreview
    );

  const isFloating = inline === true && popup.isOpen;
  const { refs, elements, floatingStyles, middlewareData } = useFloating({
    open: isFloating,
    placement: "bottom-start",
    strategy: "fixed",
    middleware: [offset(4), flip(), shift({ padding: 8 }), hide()],
    whileElementsMounted: positionInlinePopup,
  });

  const offscreen = isFloating && middlewareData.hide?.referenceHidden === true;
  useLayoutEffect(() => {
    if (!offscreen || !elements.domReference) {
      return;
    }
    const root = editor.domElement;
    if (!root) {
      return;
    }

    const preview = elements.domReference;
    // Let the user scroll away without changing the selection. Native input
    // targets the editing host, and its fixed popup won't scroll the table.
    function revealSource() {
      preview.scrollIntoView({
        block: "nearest",
        inline: "nearest",
        behavior: "instant",
      });
    }
    // Horizontal navigation moves the caret without editing the source.
    // Up and Down are handled by the editor to leave the inline node.
    function revealOnNavigation({ key }: KeyboardEvent) {
      if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(key)) {
        revealSource();
      }
    }
    root.addEventListener("keydown", revealOnNavigation, true);
    // The editor can handle paste and cut directly, bypassing beforeinput.
    const events = ["beforeinput", "paste", "cut"];
    for (const event of events) {
      root.addEventListener(event, revealSource, true);
    }
    return () => {
      root.removeEventListener("keydown", revealOnNavigation, true);
      for (const event of events) {
        root.removeEventListener(event, revealSource, true);
      }
    };
  }, [editor, elements.domReference, offscreen]);

  // Links the source input to the render error so screen readers announce it
  // when the input is focused.
  const errorId = useId();

  // What to show in place of the source: the empty state, the preview, or -
  // when the source has an error that's committed (or no last-good preview
  // to keep showing) - the error state.
  const previewContent =
    source.length === 0
      ? emptyState
      : error != null && (errorCommittedRef.current || preview == null)
        ? errorState
        : preview;

  // Whether the source is empty and the preview instead shows a button to edit it.
  const previewIsButton =
    editor.isEditable &&
    (source.length === 0 ||
      (error != null && (errorCommittedRef.current || preview == null)));

  // Opens the popup when clicking the preview.
  const handlePreviewClick = (event: MouseEvent) => {
    if (!editor.isEditable) {
      return;
    }

    event.stopPropagation();

    popup.open();
  };

  // Closes the popup when clicking the "OK" button.
  const handleOkButtonClick = (event: MouseEvent) => {
    event.stopPropagation();

    popup.close();
  };

  // `span` wrappers so inline content stays valid inside a paragraph.
  const Wrapper = inline ? "span" : "div";
  const PreviewContainer = inline ? "span" : "div";

  return (
    <Wrapper
      className={
        sourcePreviewClassName +
        (popup.isSelected ? " ProseMirror-selectednode" : "")
      }
      data-open={popup.isOpen ? "true" : "false"}
    >
      <PreviewContainer
        className={sourcePreviewContainerClassName}
        contentEditable={false}
        ref={isFloating ? refs.setReference : undefined}
        // When no source code is available, the "Add source" button should have the appropriate role.
        role={previewIsButton ? "button" : undefined}
        onClick={handlePreviewClick}
      >
        {previewContent}
      </PreviewContainer>
      <div
        className="bn-source-block-popup"
        ref={isFloating ? refs.setFloating : undefined}
        style={
          isFloating
            ? {
                ...floatingStyles,
                // visibility:hidden would remove the native caret from the source.
                ...(offscreen && { opacity: 0, pointerEvents: "none" }),
              }
            : undefined
        }
      >
        <div className="bn-code-block-source-popup-body">
          <pre
            className={
              source.length === 0 && sourcePlaceholder
                ? "bn-code-block-source-popup-input-empty"
                : undefined
            }
            data-placeholder={sourcePlaceholder}
            aria-hidden={popup.isOpen ? undefined : true}
            // Let the browser place the caret inside the positioned popup.
            onMouseDownCapture={(event) => event.stopPropagation()}
          >
            <code
              ref={contentRef}
              aria-label={sourcePlaceholder}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errorId : undefined}
            />
          </pre>
          <div
            className="bn-code-block-source-popup-ok-button-wrapper"
            contentEditable={false}
            // Keeps the "OK" button out of the tab order & accessibility tree
            // while the popup is closed (it's only clipped visually, not
            // removed from the DOM).
            inert={!popup.isOpen || offscreen}
          >
            <button
              // Prevents form submission when the editor is inside a `form`.
              type="button"
              className="bn-code-block-source-popup-ok-button"
              // Moving focus to the button would blur the editor and dismiss
              // the inline popup before the click can advance the caret.
              onMouseDown={
                inline ? (event) => event.preventDefault() : undefined
              }
              onClick={handleOkButtonClick}
            >
              {editor.dictionary.code_block.ok_button_text}
              {enterSubmits && (
                <MdKeyboardReturn
                  className="bn-code-block-source-popup-ok-button-icon"
                  aria-hidden="true"
                />
              )}
            </button>
          </div>
        </div>
        <div
          ref={errorRef}
          id={errorId}
          className="bn-code-block-source-error"
          contentEditable={false}
          style={{ display: error ? "block" : "none" }}
          // Stop ProseMirror's mouse handler before it can replace the native
          // text selection. React's bubbling handler runs after ProseMirror's.
          onMouseDownCapture={(event) => event.stopPropagation()}
          // Only announce errors and allow focus on actions while visible.
          role="alert"
          inert={!popup.isOpen || offscreen}
        >
          {error}
        </div>
      </div>
    </Wrapper>
  );
};
