// The address of the backend of the evals. It is a fixed port, so that the
// setup of a run (Node) and the eval file (the browser) agree on it without
// a message between them. A run fails at its start if the port is in use.

/** The port of the backend of the evals. */
export const EVAL_BACKEND_PORT = 3915;

/**
 * The URL of the chat route of the backend of the evals for one variant:
 * the name of its toolkit, and its model as `creator/model@upstream`.
 */
export function chatUrl(toolkit: string, model: string): string {
  const variant = new URLSearchParams({ toolkit, model });
  return `http://127.0.0.1:${EVAL_BACKEND_PORT}/chat?${variant}`;
}
