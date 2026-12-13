import { type Chat, useChat } from "@ai-sdk/react";
import {
  BlockPopover,
  FloatingUIOptions,
  useBlockNoteEditor,
  useExtension,
  useExtensionState,
} from "@blocknote/react";
import { autoUpdate, flip, offset, size } from "@floating-ui/react";
import type { UIMessage } from "ai";
import { FC, useMemo } from "react";

import type { DocumentAgentChat } from "../../../client/index.js";
import { AIMenuExtension } from "../../AIMenuExtension.js";
import { useDocumentAgent } from "../../hooks/index.js";
import { AIMenu, AIMenuProps, isRunning } from "./AIMenu.js";

/**
 * The AI menu at a block of the editor. Put it in the `BlockNoteView` of an
 * editor with the document agent extension of a mode (for example
 * `DocumentAgentExtension`) and `AIMenuExtension`. It stays open
 * during the run and the review, and its items follow the state of the
 * agent. It closes when the review ends (see `AIMenuExtension`).
 */
// The component of `@blocknote/xl-ai` with few changes: a split would hide
// its difference to main.
// oxlint-disable-next-line max-lines-per-function
export function AIMenuController<Message extends UIMessage>(props: {
  /** The chat of the agent (see `send` of the document agent extension). */
  chat: Chat<Message> & DocumentAgentChat<Message>;
  aiMenu?: FC<AIMenuProps<Message>>;
  floatingUIOptions?: FloatingUIOptions;
}) {
  const editor = useBlockNoteEditor();
  const ai = useExtension(AIMenuExtension);
  const { state } = useDocumentAgent(editor);
  const running = isRunning(useChat({ chat: props.chat }).status);

  const aiMenuState = useExtensionState(AIMenuExtension, {
    editor,
    selector: (state) => state.aiMenuState,
  });

  const blockId = aiMenuState === "closed" ? undefined : aiMenuState.blockId;

  const floatingUIOptions = useMemo<FloatingUIOptions>(
    () =>
      ({
        ...props.floatingUIOptions,
        useFloatingOptions: {
          open: aiMenuState !== "closed",
          placement: "bottom",
          middleware: [
            offset(10),
            flip(),
            size({
              apply({ rects, elements }) {
                Object.assign(elements.floating.style, {
                  width: `${rects.reference.width}px`,
                });
              },
            }),
          ],
          onOpenChange: (open) => {
            // A dismiss closes the menu only without a run and a review (see
            // `useDismissProps`).
            if (!open && aiMenuState !== "closed") {
              ai.closeAIMenu();
            }
          },
          whileElementsMounted(reference, floating, update) {
            return autoUpdate(reference, floating, update, {
              animationFrame: true,
            });
          },
          ...props.floatingUIOptions?.useFloatingOptions,
        },
        useDismissProps: {
          // Not during a run: the menu has the button Stop, and the editor
          // is read-only from the first change on. Not during a review: the
          // user decides on the changes first.
          enabled:
            aiMenuState === "closed" || (state.status === "idle" && !running),
          // We should just be able to set `referencePress: true` instead of
          // using this listener, but this doesn't seem to trigger.
          // (probably because we don't assign the referenceProps to the reference element)
          outsidePress: (event: MouseEvent) => {
            if (event.target instanceof Element) {
              const blockElement = event.target.closest(".bn-block");
              if (
                blockElement &&
                blockElement.getAttribute("data-id") === blockId
              ) {
                ai.closeAIMenu();
              }
            }

            return true;
          },
          ...props.floatingUIOptions?.useDismissProps,
        },
        elementProps: {
          style: {
            zIndex: 100,
          },
          ...props.floatingUIOptions?.elementProps,
        },
        // we use the focus manager instead of `autoFocus={true}` to prevent "page-scrolls-to-top-when-opening-the-floating-element"
        // see https://floating-ui.com/docs/floatingfocusmanager#page-scrolls-to-top-when-opening-the-floating-element
        focusManagerProps: {
          disabled: false,
          // Not modal: the menu stays open during the run and the review,
          // and the keyboard must reach the cards of the review and the
          // chat. A focus outside the menu does not close it.
          modal: false,
          closeOnFocusOut: false,
          // needed for https://github.com/floating-ui/floating-ui/pull/3202
          // (related: https://github.com/mui/base-ui/issues/3950)
          getInsideElements: () => {
            if (!editor.domElement) {
              return [];
            }
            return [editor.domElement];
          },
          ...props.floatingUIOptions?.focusManagerProps,
        },
      }) satisfies FloatingUIOptions,
    [
      ai,
      aiMenuState,
      blockId,
      state.status,
      running,
      props.floatingUIOptions,
      editor.domElement,
    ],
  );

  const Component = props.aiMenu || AIMenu;

  return (
    <BlockPopover blockId={blockId} {...floatingUIOptions}>
      {aiMenuState !== "closed" && <Component chat={props.chat} />}
    </BlockPopover>
  );
}
