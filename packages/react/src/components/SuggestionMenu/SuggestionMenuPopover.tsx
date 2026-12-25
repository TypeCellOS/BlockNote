import {
  SuggestionMenu,
  type SuggestionMenuOptions,
} from "@blocknote/core/extensions";
import { type Middleware } from "@floating-ui/react";
import { type ReactNode, useMemo } from "react";

import { PortalElementOverride } from "../../editor/PortalElementOverride.js";
import { useEditorDOMElement } from "../../hooks/useEditorDomElement.js";
import { useExtension, useExtensionState } from "../../hooks/useExtension.js";
import { useIsomorphicLayoutEffect } from "../../util/useIsomorphicLayoutEffect.js";
import { FloatingUIOptions } from "../Popovers/FloatingUIOptions.js";
import {
  GenericPopover,
  GenericPopoverReference,
} from "../Popovers/GenericPopover.js";
import { suggestionMenuMiddleware } from "./suggestionMenuMiddleware.js";

/** Shared positioning and registration for the public suggestion controllers. */
export function SuggestionMenuPopover(props: {
  triggerCharacter: string;
  shouldOpen?: SuggestionMenuOptions["shouldOpen"];
  minQueryLength?: number;
  floatingUIOptions?: FloatingUIOptions;
  portalElement?: HTMLElement | null;
  enabled?: boolean;
  middleware?: Middleware[];
  zIndex?: number;
  children: (props: {
    query: string;
    closeMenu: () => void;
    clearQuery: () => void;
  }) => ReactNode;
}) {
  const {
    triggerCharacter,
    shouldOpen,
    minQueryLength,
    enabled = true,
    middleware = suggestionMenuMiddleware,
    zIndex = 80,
  } = props;
  const editorDOMElement = useEditorDOMElement();
  const suggestionMenu = useExtension(SuggestionMenu);

  // The editor takes input from the layout phase on, so a passive effect would
  // miss a trigger typed before it runs.
  useIsomorphicLayoutEffect(() => {
    if (enabled) {
      suggestionMenu.addSuggestionMenu({ triggerCharacter, shouldOpen });
    }
  }, [enabled, suggestionMenu, triggerCharacter, shouldOpen]);

  const state = useExtensionState(SuggestionMenu);
  // The selector shallow-compares core's position snapshot, so only a move
  // (not typing more of the query) gives the popover a new reference.
  const referencePos = useExtensionState(SuggestionMenu, {
    selector: (state) => state?.referencePos,
  });
  const element = editorDOMElement?.firstElementChild ?? undefined;
  const reference = useMemo<GenericPopoverReference>(
    () => ({
      // A descendant lets Floating UI observe scrolling of the editor itself.
      element,
      // Layout shifts can move the trigger without updating the snapshot.
      getBoundingClientRect: () =>
        editorDOMElement
          ?.querySelector(".bn-suggestion-decorator")
          ?.getBoundingClientRect() ??
        referencePos ??
        new DOMRect(),
    }),
    [editorDOMElement, element, referencePos],
  );
  const open = state?.show && state.triggerCharacter === triggerCharacter;
  const floatingUIOptions = useMemo<FloatingUIOptions>(
    () => ({
      ...props.floatingUIOptions,
      useFloatingOptions: {
        open,
        onOpenChange: (open) => {
          if (!open) {
            suggestionMenu.closeMenu();
          }
        },
        placement: "bottom-start",
        middleware,
        ...props.floatingUIOptions?.useFloatingOptions,
      },
      focusManagerProps: {
        disabled: true,
        ...props.floatingUIOptions?.focusManagerProps,
      },
      elementProps: {
        // Prevent editor blur when clicking the scrollbar.
        onMouseDownCapture: (event) => event.preventDefault(),
        style: { zIndex },
        ...props.floatingUIOptions?.elementProps,
      },
    }),
    [props.floatingUIOptions, open, suggestionMenu, middleware, zIndex],
  );

  if (
    !enabled ||
    !state ||
    (!state.ignoreQueryLength &&
      minQueryLength &&
      (state.query.startsWith(" ") || state.query.length < minQueryLength))
  ) {
    return null;
  }

  return (
    <PortalElementOverride target={props.portalElement ?? undefined}>
      <GenericPopover reference={reference} {...floatingUIOptions}>
        {props.children({
          query: state.query,
          closeMenu: suggestionMenu.closeMenu,
          clearQuery: suggestionMenu.clearQuery,
        })}
      </GenericPopover>
    </PortalElementOverride>
  );
}
