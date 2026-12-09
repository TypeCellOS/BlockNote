function keepTabOnControl(event: KeyboardEvent) {
  if (
    event.key === "Tab" &&
    event.target === event.currentTarget &&
    event.target instanceof Element &&
    event.target.closest("[data-focus-cycle]") &&
    event.target.closest<HTMLElement>(".bn-editor")?.isContentEditable
  ) {
    event.preventDefault();
    event.stopPropagation();
  }
}

/** Marks a single block control at its render site. Also usable as a React ref. */
export function markBlockFocusContainer(element: HTMLElement | null) {
  if (!element) {
    return;
  }
  element.setAttribute("data-focus-container", "");
  if (element.tabIndex < 0) {
    element.tabIndex = -1;
  }
  element.addEventListener("keydown", keepTabOnControl);
}
