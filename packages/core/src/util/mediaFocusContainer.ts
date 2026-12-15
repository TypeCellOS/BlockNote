/** Mark the group as the F6 stop for the browser's native controls. */
export function markMediaFocusContainer(group: HTMLElement | null) {
  group?.setAttribute("data-focus-container", "media");
}
