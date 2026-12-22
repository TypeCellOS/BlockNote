import { mergeCSSClasses } from "@blocknote/core";
import { useComponentsContext } from "@blocknote/react";
import type { FocusEvent } from "react";
import { RiCheckFill, RiCloseFill } from "react-icons/ri";

import type { ReviewArea } from "../../../client/index.js";
import { useAIDictionary } from "../../hooks/index.js";
import { agentAuthor } from "./agentAuthor.js";

/**
 * The card of one area of the changes of the agent, in the shape of a
 * comment thread of the comments UI (`Components.Comments.*` of the
 * skin): the header has the text of the change, and each reason of the
 * agent is a comment of the agent. The actions of the first comment are
 * the decision: Accept and Reject.
 *
 * The pointer on the card, or the focus in it, marks the card and the
 * changes of the area in the editor.
 *
 * @internal
 */
export function ReviewCard(props: {
  area: ReviewArea;
  /** The text of the change, for the header of the card. */
  headerText: string;
  /** True if the card is marked: the pointer is on it, or it has the focus. */
  selected: boolean;
  onMark: (marked: boolean) => void;
  /** The focus came into the card; `byKeyboard` is true for a focus by a key. */
  onFocus: (byKeyboard: boolean) => void;
  onAccept: () => void;
  onReject: () => void;
}) {
  const Components = useComponentsContext()!;
  const dict = useAIDictionary();
  const author = agentAuthor(dict);
  // An area always has a comment, also if the agent gave no reason.
  let reasons = props.area.reasons;
  if (reasons.length === 0) {
    reasons = [dict.review.no_reason];
  }

  function onBlur(event: FocusEvent) {
    // A move of the focus inside the card keeps the mark.
    if (!event.currentTarget.contains(event.relatedTarget)) {
      props.onMark(false);
    }
  }

  return (
    // The card of the skin has no props for the pointer and for a name: a
    // group around it has them.
    <div
      role={"group"}
      aria-label={dict.review.change_label(props.area.id)}
      className={"bn-ai-review-item"}
      onPointerEnter={() => props.onMark(true)}
      onPointerLeave={() => props.onMark(false)}
    >
      <Components.Comments.Card
        className={mergeCSSClasses("bn-thread", "bn-ai-review-card")}
        headerText={props.headerText}
        selected={props.selected}
        tabIndex={0}
        onFocus={(event) =>
          props.onFocus(
            event.target instanceof Element &&
              event.target.matches(":focus-visible"),
          )
        }
        onBlur={onBlur}
      >
        <Components.Comments.CardSection className={"bn-thread-comments"}>
          {reasons.map((reason, index) => (
            <Components.Comments.Comment
              key={index}
              className={"bn-thread-comment"}
              authorInfo={author}
              // The log has no time for a tool call.
              timeString={""}
              edited={false}
              showActions={index === 0}
              actions={
                index === 0 ? (
                  <DecisionActions
                    onAccept={props.onAccept}
                    onReject={props.onReject}
                  />
                ) : undefined
              }
            >
              <div className={"bn-ai-review-reason"}>{reason}</div>
            </Components.Comments.Comment>
          ))}
        </Components.Comments.CardSection>
      </Components.Comments.Card>
    </div>
  );
}

/**
 * The decision on one area, as the actions of a comment: Accept and
 * Reject.
 */
function DecisionActions(props: {
  onAccept: () => void;
  onReject: () => void;
}) {
  const Components = useComponentsContext()!;
  const dict = useAIDictionary();
  return (
    <Components.Generic.Toolbar.Root
      variant={"action-toolbar"}
      className={mergeCSSClasses("bn-action-toolbar", "bn-ai-review-actions")}
      trapFocus={false}
    >
      <Components.Generic.Toolbar.Button
        label={dict.ai_menu.actions.accept.title}
        mainTooltip={dict.ai_menu.actions.accept.title}
        variant={"compact"}
        onClick={props.onAccept}
      >
        <RiCheckFill size={16} />
      </Components.Generic.Toolbar.Button>
      <Components.Generic.Toolbar.Button
        label={dict.review.reject}
        mainTooltip={dict.review.reject}
        variant={"compact"}
        onClick={props.onReject}
      >
        <RiCloseFill size={16} />
      </Components.Generic.Toolbar.Button>
    </Components.Generic.Toolbar.Root>
  );
}
