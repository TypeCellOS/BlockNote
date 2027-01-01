/**
 * Gives the URL of a media element (`<img>`, `<video>`, `<audio>` or
 * `<embed>`), or `undefined` if it has none. The parse gives no block for a
 * media element without a URL.
 */
export function parseMediaUrl(
  element:
    | HTMLImageElement
    | HTMLVideoElement
    | HTMLAudioElement
    | HTMLEmbedElement,
  figure?: HTMLElement,
): string | undefined {
  // BlockNote's own HTML has the URL in `data-url`, on the figure of the
  // element or on the element. The generic parse of the props reads that
  // attribute after the parse of the block, so it has priority here too.
  const dataUrl =
    figure?.getAttribute("data-url") ?? element.getAttribute("data-url");
  if (dataUrl !== null) {
    return dataUrl.trim() ? dataUrl : undefined;
  }

  // An empty `src` property can resolve to the URL of the active document.
  if (element.getAttribute("src")?.trim()) {
    return element.src;
  }

  if (element.localName !== "video" && element.localName !== "audio") {
    return undefined;
  }

  // Only direct `<source>` children belong to this player. Sources inside
  // fallback content (such as a nested `<picture>`) are unrelated.
  for (const source of element.querySelectorAll<HTMLSourceElement>(
    ":scope > source[src]",
  )) {
    if (source.getAttribute("src")?.trim()) {
      return source.src;
    }
  }

  return undefined;
}
