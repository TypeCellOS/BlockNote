import { type FormEvent, useState } from "react";

/** A field for a request to the agent, with a button that sends it. */
export function PromptField(props: {
  /** False while the agent cannot take a request. */
  enabled: boolean;
  onSend: (prompt: string) => void;
}) {
  const [prompt, setPrompt] = useState("Correct the spelling mistakes.");

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (prompt.trim() !== "") {
      props.onSend(prompt);
    }
  }

  return (
    <form className="document-agent-prompt" onSubmit={onSubmit}>
      <input
        aria-label="Request for the AI"
        value={prompt}
        onChange={(event) => setPrompt(event.target.value)}
      />
      <button type="submit" disabled={!props.enabled}>
        Send
      </button>
    </form>
  );
}
