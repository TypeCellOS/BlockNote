/** Marks a single block control at its render site. Also usable as a React ref. */
export function markBlockFocusContainer(element: HTMLElement | null) {
  element?.setAttribute("data-focus-container", "");
}
