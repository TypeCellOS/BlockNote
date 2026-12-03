export function parseFigureElement<Tag extends keyof HTMLElementTagNameMap>(
  figureElement: HTMLElement,
  targetTag: Tag,
) {
  const targetElement = figureElement.querySelector(targetTag);
  if (!targetElement) {
    return undefined;
  }

  const captionElement = figureElement.querySelector("figcaption");
  const caption = captionElement?.textContent ?? undefined;

  return { targetElement, caption };
}
