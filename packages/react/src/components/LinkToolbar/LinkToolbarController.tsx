import { isDOMNode } from "@blocknote/core";
import { LinkToolbarExtension } from "@blocknote/core/extensions";
import { flip, offset, safePolygon } from "@floating-ui/react";
import { Range } from "@tiptap/core";
import { FC, useEffect, useMemo, useState } from "react";

import { useBlockNoteEditor } from "../../hooks/useBlockNoteEditor.js";
import { useEditorDOMElement } from "../../hooks/useEditorDomElement.js";
import { useEditorState } from "../../hooks/useEditorState.js";
import { useExtension } from "../../hooks/useExtension.js";
import { PortalElementOverride } from "../../editor/PortalElementOverride.js";
import { FloatingUIOptions } from "../Popovers/FloatingUIOptions.js";
import {
  GenericPopover,
  GenericPopoverReference,
} from "../Popovers/GenericPopover.js";
import { LinkToolbar } from "./LinkToolbar.js";
import { LinkToolbarProps } from "./LinkToolbarProps.js";

export const LinkToolbarController = (props: {
  linkToolbar?: FC<LinkToolbarProps>;
  floatingUIOptions?: FloatingUIOptions;
  /**
   * Override the DOM node this floating element portals into. Falls back to
   * the ambient portal element (the element wrapping the editor by default)
   * when omitted.
   */
  portalElement?: HTMLElement;
}) => {
  const editor = useBlockNoteEditor<any, any, any>();

  // Reactive, not a one-off read: the editor can be locked and unlocked while
  // this component stays mounted (a version preview does exactly that), and a
  // read-only editor must not offer link editing.
  const isEditable = useEditorState({
    editor,
    selector: ({ editor: current }) => current?.isEditable ?? false,
  });

  const [toolbarOpen, setToolbarOpen] = useState(false);
  const [toolbarPositionFrozen, setToolbarPositionFrozen] = useState(false);

  const editorDOMElement = useEditorDOMElement();

  const linkToolbar = useExtension(LinkToolbarExtension);

  // Because the toolbar opens with a delay when a link is hovered by the mouse
  // cursor, We need separate `toolbarOpen` and `link` states.
  const [link, setLink] = useState<
    | {
        cursorType: "text" | "mouse";
        url: string;
        text: string;
        range: Range;
        element: HTMLAnchorElement;
      }
    | undefined
  >(undefined);
  // Updates the link to show the toolbar for. Uses the link found at the text
  // cursor position. If there is none, uses the link hovered by the mouse
  // cursor. Otherwise, the toolbar remains closed.
  useEffect(() => {
    if (!isEditable) {
      // Nothing to open a toolbar for, and any link picked up while the editor
      // was still editable has to go — otherwise it would reappear the moment
      // editing resumes.
      // eslint-disable-next-line react/set-state-in-effect
      setLink(undefined);
      // eslint-disable-next-line react/set-state-in-effect
      setToolbarOpen(false);
      return;
    }

    const textCursorCallback = () => {
      if (!editor.isFocused({ includeEditorUI: true })) {
        return;
      }

      const textCursorLink = linkToolbar.getLinkAtSelection();
      const element = textCursorLink
        ? linkToolbar.getLinkElementAtPos(textCursorLink.range.from)
        : null;
      if (!textCursorLink || !element) {
        setLink(undefined);

        if (!toolbarPositionFrozen) {
          setToolbarOpen(false);
        }

        return;
      }

      setLink({
        cursorType: "text",
        url: textCursorLink.mark.attrs.href as string,
        text: textCursorLink.text,
        range: textCursorLink.range,
        element,
      });

      if (!toolbarPositionFrozen) {
        setToolbarOpen(true);
      }
    };

    // At no point in this callback is `setToolbarOpen` called, even though
    // hovering a link with the mouse cursor should open the toolbar. This is
    // because the FloatingUI `useHover` hook basically does this for us, so we
    // only need to update `link` when a new one is hovered.
    const mouseCursorCallback = (event: MouseEvent) => {
      // Links selected by the text cursor take priority over those hovered by
      // the mouse cursor.
      if (link !== undefined && link.cursorType === "text") {
        return;
      }

      if (!isDOMNode(event.target)) {
        return;
      }

      const mouseCursorLink = linkToolbar.getLinkAtElement(event.target);
      const element = mouseCursorLink
        ? linkToolbar.getLinkElementAtPos(mouseCursorLink.range.from)
        : null;
      if (!mouseCursorLink || !element) {
        return;
      }

      setLink({
        cursorType: "mouse",
        url: mouseCursorLink.mark.attrs.href as string,
        text: mouseCursorLink.text,
        range: mouseCursorLink.range,
        element,
      });
    };

    const destroyOnChangeHandler = editor.onChange(() => {
      if (!editor.isFocused({ includeEditorUI: true })) {
        // Document edits can shift or remove a hovered link's stored range;
        // invalidate it so a later edit or delete cannot target a stale position.
        if (link !== undefined) {
          setLink(undefined);
          setToolbarOpen(false);
          setToolbarPositionFrozen(false);
        }
        return;
      }

      textCursorCallback();
    });
    const destroyOnSelectionChangeHandler =
      editor.onSelectionChange(textCursorCallback);
    const destroyOnFocusChangeHandler = editor.onFocusChange(
      (_editor, { focused }) => {
        if (!focused) {
          if (link?.cursorType === "text") {
            setLink(undefined);
            setToolbarOpen(false);
            setToolbarPositionFrozen(false);
          }
          return;
        }

        // Only re-evaluate when focus enters the content area itself; moving
        // focus into editor UI (such as a hover toolbar's edit form) should not
        // replace or clear a hover-opened toolbar.
        if (editor.isFocused()) {
          textCursorCallback();
        }
      },
      { includeEditorUI: true },
    );

    editorDOMElement?.addEventListener("mouseover", mouseCursorCallback);

    return () => {
      destroyOnChangeHandler();
      destroyOnSelectionChangeHandler();
      destroyOnFocusChangeHandler();
      editorDOMElement?.removeEventListener("mouseover", mouseCursorCallback);
    };
  }, [
    editor,
    editorDOMElement,
    isEditable,
    linkToolbar,
    link,
    toolbarPositionFrozen,
  ]);

  const floatingUIOptions = useMemo<FloatingUIOptions>(
    () => ({
      ...props.floatingUIOptions,
      useFloatingOptions: {
        open: toolbarOpen,
        onOpenChange: (open, _event, reason) => {
          if (toolbarPositionFrozen) {
            return;
          }

          // We want to prioritize `selectionLink` over `mouseHoverLink`, so we
          // ignore opening/closing from hover events.
          if (
            link !== undefined &&
            link.cursorType === "text" &&
            reason === "hover"
          ) {
            return;
          }

          if (reason === "escape-key") {
            editor.focus();
          }

          setToolbarOpen(open);
        },
        placement: "top-start",
        middleware: [offset(10), flip()],
        ...props.floatingUIOptions?.useFloatingOptions,
      },
      useHoverProps: {
        // `useHover` hook only enabled when a link is hovered with the
        // mouse.
        enabled: link !== undefined && link.cursorType === "mouse",
        delay: {
          open: 250,
          close: 250,
        },
        handleClose: safePolygon(),
        ...props.floatingUIOptions?.useHoverProps,
      },
      focusManagerProps: {
        disabled: true,
        ...props.floatingUIOptions?.focusManagerProps,
      },
      elementProps: {
        style: {
          zIndex: 50,
        },
        ...props.floatingUIOptions?.elementProps,
      },
    }),
    [editor, link, props.floatingUIOptions, toolbarOpen, toolbarPositionFrozen],
  );

  const linkElement = link?.element;
  const reference = useMemo<GenericPopoverReference | undefined>(
    () => (linkElement ? { element: linkElement } : undefined),
    [linkElement],
  );

  if (!isEditable) {
    return null;
  }

  const Component = props.linkToolbar || LinkToolbar;

  return (
    <PortalElementOverride target={props.portalElement}>
      <GenericPopover reference={reference} {...floatingUIOptions}>
        {link && (
          <Component
            url={link.url}
            text={link.text}
            range={link.range}
            setToolbarOpen={setToolbarOpen}
            setToolbarPositionFrozen={setToolbarPositionFrozen}
          />
        )}
      </GenericPopover>
    </PortalElementOverride>
  );
};
