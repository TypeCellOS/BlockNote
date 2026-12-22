import {
  type BlockNoteEditor,
  isDOMHTMLElement,
  mergeCSSClasses,
  UnreachableCaseError,
} from "@blocknote/core";
import {
  useBlockNoteEditor,
  useComponentsContext,
  useDictionary,
  useExtension,
} from "@blocknote/react";
import { useEffect, useRef, useState } from "react";

import {
  DocumentAgentAreaMark,
  type DocumentAgentState,
} from "../../../client/index.js";
import { useAIDictionary, useDocumentAgent } from "../../hooks/index.js";
import type { AIDictionary } from "../../i18n/index.js";
import { ReviewCard } from "./ReviewCard.js";

/** The length of the text of a change in the header of a card. */
const HEADER_LENGTH = 30;

/**
 * The review of the changes of the agent, in the pattern of the threads
 * sidebar of the comments UI: a card for each area, in the sequence of the
 * document, with the reasons of the agent and the decision; "Accept all"
 * and "Reject all"; and the announcement of the review for a screen reader.
 *
 * It needs the context of the editor: render it in the `BlockNoteView` (to
 * show it at a different place of the page, use `RenderInPortalElement`).
 * The editor has a document agent extension of the proposal, which adds
 * the mark of one area (`DocumentAgentAreaMark`).
 * 
 * YED: I feel this should be merged with the comments sidebar; a single sidebar should be able to show different kind of Annotations.
 */
export function ReviewPanel() {
  const editor = useBlockNoteEditor<any, any, any>();
  const Components = useComponentsContext()!;
  const dict = useAIDictionary();
  const { agent, state } = useDocumentAgent(editor);
  const areaMark = useExtension(DocumentAgentAreaMark, { editor });
  const headerTexts = useHeaderTexts(areaMark, state);
  /** The number of the card under the pointer or with the focus. */
  const [marked, setMarked] = useState<number | undefined>();
  // The mark follows the card. After a decision, the areas get new
  // numbers, and the card with the focus can show the next area: a change
  // of the document ended the mark, thus it is set again.
  useEffect(() => {
    areaMark.mark(state.status === "reviewing" ? marked : undefined);
  }, [areaMark, marked, state]);
  const { panel, decide } = useFocusAfterDecision(editor, state);

  function onFocus(area: number, byKeyboard: boolean) {
    setMarked(area);
    // At once, not in the effect: the scroll needs the mark.
    areaMark.mark(area);
    // Only for the keyboard: a scroll between the press and the release of
    // the pointer moves the button away, and the click is lost.
    if (byKeyboard) {
      areaMark.scrollToMark();
    }
  }

  return (
    <div
      ref={panel}
      className={mergeCSSClasses("bn-threads-sidebar", "bn-ai-review-panel")}
      role={"region"}
      aria-label={dict.review.panel_label}
    >
      <div className={"bn-ai-review-announcement"} aria-live={"polite"}>
        {announcementOf(dict, state)}
      </div>
      {state.status === "reviewing" &&
        state.areas.map((area) => (
          <ReviewCard
            key={area.id}
            area={area}
            headerText={headerTexts.get(area.id) ?? ""}
            selected={marked === area.id}
            onMark={(on) => setMarked(on ? area.id : undefined)}
            onFocus={(byKeyboard) => onFocus(area.id, byKeyboard)}
            onAccept={() => decide(() => agent.accept(area))}
            onReject={() => decide(() => agent.reject(area))}
          />
        ))}
      {state.status === "reviewing" && (
        <Components.Generic.Toolbar.Root
          variant={"action-toolbar"}
          className={mergeCSSClasses("bn-action-toolbar", "bn-ai-review-all")}
          trapFocus={false}
        >
          <Components.Generic.Toolbar.Button
            mainTooltip={dict.review.accept_all}
            onClick={() => decide(() => agent.acceptAll())}
          >
            {dict.review.accept_all}
          </Components.Generic.Toolbar.Button>
          <Components.Generic.Toolbar.Button
            mainTooltip={dict.review.reject_all}
            onClick={() => decide(() => agent.rejectAll())}
          >
            {dict.review.reject_all}
          </Components.Generic.Toolbar.Button>
        </Components.Generic.Toolbar.Root>
      )}
    </div>
  );
}

/**
 * The text of the header of each card: a word of the dictionary of core for
 * the kind of the change, and its new text or its removed text, as the
 * header of a comment thread has the text that the comment is about.
 */
function useHeaderTexts(
  areaMark: {
    textsOf: () => Map<number, { inserted: string; removed: string }>;
  },
  state: DocumentAgentState,
): Map<number, string> {
  const words = useDictionary().suggestion_changes;
  const texts = new Map<number, string>();
  if (state.status !== "reviewing") {
    return texts;
  }
  const changes = areaMark.textsOf();
  for (const area of state.areas) {
    const { inserted = "", removed = "" } = changes.get(area.id) ?? {};
    if (inserted !== "" && removed !== "") {
      texts.set(area.id, `${words.changed}: ${shortened(inserted)}`);
    } else if (inserted !== "") {
      texts.set(area.id, `${words.inserted}: ${shortened(inserted)}`);
    } else if (removed !== "") {
      texts.set(area.id, `${words.deleted}: ${shortened(removed)}`);
    } else {
      texts.set(area.id, words.formatting_change);
    }
  }
  return texts;
}

/** A text for a header: its start, with "…" if it is longer. */
function shortened(text: string): string {
  if (text.length > HEADER_LENGTH) {
    return `${text.slice(0, HEADER_LENGTH)}…`;
  }
  return text;
}

/**
 * Keeps the focus after a decision in the panel. The button of the
 * decision can go away: the card of the last area, or each card at the end
 * of the review. The focus then goes to the last card, or to the editor at
 * the end of the review. Gives the element of the panel and the function
 * that runs a decision.
 */
function useFocusAfterDecision(
  editor: BlockNoteEditor<any, any, any>,
  state: DocumentAgentState,
) {
  const panel = useRef<HTMLDivElement>(null);
  /** True if the panel had the focus at the last decision. */
  const hadFocus = useRef(false);
  useEffect(() => {
    if (!hadFocus.current) {
      return;
    }
    hadFocus.current = false;
    // A card that stays keeps the focus: it shows the next area.
    if (panel.current?.contains(document.activeElement)) {
      return;
    }
    const cards = panel.current?.querySelectorAll(".bn-ai-review-card");
    const card = cards?.[cards.length - 1];
    if (isDOMHTMLElement(card)) {
      card.focus();
    } else {
      editor.focus();
    }
  }, [editor, state]);
  function decide(apply: () => void) {
    hadFocus.current = panel.current?.contains(document.activeElement) ?? false;
    apply();
  }
  return { panel, decide };
}

/**
 * The announcement of the review for a screen reader: how many changes wait
 * for a decision. The AI menu and the chat panel tell the run.
 */
function announcementOf(dict: AIDictionary, state: DocumentAgentState): string {
  switch (state.status) {
    case "idle":
      return "";
    case "reviewing":
      return dict.review.waiting(state.areas.length);
    default:
      throw new UnreachableCaseError(state);
  }
}
