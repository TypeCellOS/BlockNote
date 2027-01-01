import { FC, useCallback, useRef } from "react";

import {
  PortalElementAnchor,
  RenderInPortalElement,
  useRootPortalElement,
} from "../../editor/PortalElementOverride.js";
import { UIModeContext } from "../../editor/UIModeContext.js";
import { useBlockNoteEditor } from "../../hooks/useBlockNoteEditor.js";
import { useEditorDirection } from "../../hooks/useEditorDirection.js";
import { useEditorFocus } from "../../hooks/useEditorFocus.js";
import { FormattingToolbarProps } from "./FormattingToolbarProps.js";
import { FormattingToolbar } from "./FormattingToolbar.js";
import { useVirtualKeyboard } from "./useVirtualKeyboard.js";

function findPinnedScrollContainer(editorElement: HTMLElement | undefined) {
  const window = editorElement?.ownerDocument.defaultView;
  let container = editorElement?.closest(".bn-scroll-container");
  while (container) {
    if (window?.getComputedStyle(container).position === "fixed") {
      return container;
    }
    // An embedded example can disable its own wrapper and use the outer one.
    container = container.parentElement?.closest(".bn-scroll-container");
  }
  return null;
}

/**
 * Mobile formatting toolbar controller.
 *
 * Pins the formatting toolbar to the bottom of the visual viewport — just above
 * the on-screen keyboard — positioning itself purely from the `--bn-vv-*` CSS
 * variables published by {@link useVirtualKeyboard} (see
 * `.bn-mobile-formatting-toolbar` in the styles), so it needs no re-render to
 * follow the viewport.
 *
 * The toolbar is portaled into a container mounted in the editor's shadow root
 * (to retain its styles), or its document body, unless explicitly overridden, rather
 * than rendered inline in the editor container. The editor commonly lives inside
 * a scrolling/pinned container (e.g. the `bn-scroll-container` layout), and on
 * iOS that container's `-webkit-overflow-scrolling` stacking context paints the
 * `position: fixed` toolbar behind page content like footers; rendering at the
 * root level avoids that. It provides a `"mobile"` {@link UIModeContext} so its
 * buttons know to portal their dropdowns (into the escaped portal target,
 * escaping the editor container's overflow) and to suppress moving focus into
 * them, which would blur the editor and dismiss the keyboard. React context
 * (editor, components, theme provider) still flows through the portal.
 *
 * Shown while the virtual keyboard is open and this editor holds focus. The
 * focus check is essential when multiple editors share a page: the virtual
 * keyboard is a single, page-wide signal, so without it every editor's
 * controller would show its toolbar whenever any editor (or any other input)
 * opened the keyboard. Touch toolbar buttons `preventDefault` on pointer down
 * to keep the editor focused, so tapping them doesn't dismiss the toolbar.
 */
export const MobileFormattingToolbarController = (props: {
  formattingToolbar?: FC<FormattingToolbarProps>;
  portalElement?: HTMLElement;
}) => {
  const keyboardOpen = useVirtualKeyboard();
  const rootPortalElement = useRootPortalElement();
  const target = props.portalElement ?? rootPortalElement;

  // Whether the user is still interacting with this editor: content focus or
  // focus within its UI (a toolbar popover's input, portalled into
  // a registered portal element, must not hide the toolbar — unmounting it would
  // take the popover down with it).
  const focused = useEditorFocus({ includeEditorUI: true });

  if (!keyboardOpen || !focused || !target) {
    return null;
  }

  return (
    <RenderInPortalElement target={target}>
      <UIModeContext.Provider value="mobile">
        <MobileFormattingToolbar
          component={props.formattingToolbar ?? FormattingToolbar}
        />
      </UIModeContext.Provider>
    </RenderInPortalElement>
  );
};

function MobileFormattingToolbar({
  component: Component,
}: {
  component: FC<FormattingToolbarProps>;
}) {
  const editor = useBlockNoteEditor();
  const direction = useEditorDirection();
  const scrollContainer = useRef<Element | null>(null);

  const attachToolbar = useCallback(
    (toolbar: HTMLDivElement | null) => {
      // The toolbar is portaled, so find its scroll container from the editor.
      scrollContainer.current?.removeAttribute("data-bn-mobile-toolbar");
      scrollContainer.current = toolbar
        ? findPinnedScrollContainer(editor.domElement)
        : null;
      scrollContainer.current?.setAttribute("data-bn-mobile-toolbar", "");
    },
    [editor],
  );

  // The anchor is rendered next to the toolbar, not inside it: the toolbar
  // scrolls horizontally, and iOS WebKit clips positioned descendants of a
  // scroll container, so its dropdowns must not be descendants of it.
  return (
    // The root-level portal no longer inherits the editor's direction.
    // Keep the strip and its sibling popover anchor in the same layout.
    <div dir={direction}>
      <PortalElementAnchor>
        <div className="bn-mobile-formatting-toolbar" ref={attachToolbar}>
          <Component />
        </div>
      </PortalElementAnchor>
    </div>
  );
}
