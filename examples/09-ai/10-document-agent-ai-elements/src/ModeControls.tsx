import { loadAddress } from "./address.js";
import { DIRECT, DISPLAY, MODE, type Mode } from "./config.js";

/** A choice of the mode select: a mode, and for the proposal mode its display. */
type ModeChoice = {
  /** The value of the choice in the select. */
  value: string;
  label: string;
  mode: Mode;
  /** The display of the proposal mode. The Yjs mode has one display. */
  display?: "net-difference" | "marked-view";
};

/** The choices of the mode select, in their order. */
const CHOICES: readonly ModeChoice[] = [
  {
    value: "proposal",
    label: "Proposal",
    mode: "proposal",
    display: "net-difference",
  },
  {
    value: "proposal-marked-view",
    label: "Proposal, marked view (experimental)",
    mode: "proposal",
    display: "marked-view",
  },
  { value: "yjs", label: "Yjs 14 (YHub)", mode: "yjs" },
];

/** The choice that the page shows now. */
const SHOWN = CHOICES.find(
  (choice) =>
    choice.mode === MODE &&
    (choice.display === undefined || choice.display === DISPLAY),
);

/**
 * The controls of the mode of the example: the select of the mode (with
 * the displays of the proposal mode), and the checkbox of the direct mode.
 * A change loads the page again with a new document and a new chat: each
 * mode has its own documents.
 */
export function ModeControls(props: { disabled: boolean }) {
  return (
    <>
      <select
        aria-label="Mode"
        className="border-border bg-background h-8 rounded-md border px-2 text-sm"
        value={SHOWN?.value}
        disabled={props.disabled}
        onChange={(event) => {
          const choice = CHOICES.find(
            ({ value }) => value === event.target.value,
          );
          if (choice !== undefined) {
            loadAddress({
              remove: ["display", "doc", "chat"],
              set: { mode: choice.mode, display: choice.display },
            });
          }
        }}
      >
        {CHOICES.map((choice) => (
          <option key={choice.value} value={choice.value}>
            {choice.label}
          </option>
        ))}
      </select>
      <label
        className="flex items-center gap-1.5 text-sm"
        title="Each change of the agent goes into the document at once, with no review."
      >
        <input
          type="checkbox"
          checked={DIRECT}
          disabled={props.disabled}
          onChange={(event) =>
            loadAddress({
              remove: ["direct", "doc", "chat"],
              set: { direct: event.target.checked ? "true" : undefined },
            })
          }
        />
        Direct
      </label>
    </>
  );
}
