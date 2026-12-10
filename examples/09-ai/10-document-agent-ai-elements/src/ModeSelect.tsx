import { loadAddress } from "./address.js";
import { Button } from "./components/ui/button.js";
import { DISPLAY, MODE, type Mode } from "./config.js";

/** A choice of the selector: a mode, and for the review mode its display. */
type PageVariant = {
  label: string;
  /** The text of the tooltip: what the choice does. */
  description: string;
  mode: Mode;
  /** The display of the review mode. The other modes have one display. */
  display?: "net-difference" | "marked-view";
};

/** The choices of the selector, in their order on the page. */
const VARIANTS: readonly PageVariant[] = [
  {
    label: "Review",
    description:
      "The changes of the agent are suggestions in a proposal on the AI server.",
    mode: "review",
    display: "net-difference",
  },
  {
    label: "Review, marked view",
    description:
      "The review mode with the marked view (experimental): a suggestion stays from its tool call to a decision.",
    mode: "review",
    display: "marked-view",
  },
  {
    label: "Direct",
    description: "Each change of the agent goes into the document at once.",
    mode: "direct",
  },
  {
    label: "Yjs",
    description:
      "The document is a document of Yjs 14 in YHub, with the changes of the agent as suggestions.",
    mode: "yjs",
  },
];

/** True if the page shows this variant now. */
function isShown(variant: PageVariant): boolean {
  return (
    variant.mode === MODE &&
    (variant.display === undefined || variant.display === DISPLAY)
  );
}

/**
 * The selector of the mode of the example (see `Mode`), with the displays of
 * the review mode. A different choice loads the page again with a new
 * document and a new chat: each mode has its own documents.
 */
export function ModeSelect(props: { disabled: boolean }) {
  return (
    <div role="group" aria-label="Mode" className="flex gap-1">
      {VARIANTS.map((variant) => (
        <Button
          key={variant.label}
          type="button"
          size="sm"
          variant={isShown(variant) ? "default" : "outline"}
          aria-pressed={isShown(variant)}
          title={variant.description}
          disabled={props.disabled}
          onClick={() => {
            if (!isShown(variant)) {
              loadAddress({
                remove: ["display", "doc", "chat"],
                set: { mode: variant.mode, display: variant.display },
              });
            }
          }}
        >
          {variant.label}
        </Button>
      ))}
    </div>
  );
}
