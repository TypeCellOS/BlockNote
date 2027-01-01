import { parseFigureElement } from "./parseFigureElement.js";
import { parseMediaUrl } from "./parseMediaUrl.js";

export function parseMediaElement<
  Tag extends "img" | "video" | "audio" | "embed",
>(element: HTMLElement, tag: Tag) {
  const figure = element.localName === "figure" ? element : undefined;
  const parsedFigure = figure && parseFigureElement(figure, tag);
  let media: HTMLElementTagNameMap[Tag] | null;
  if (figure) {
    media = parsedFigure?.targetElement ?? null;
  } else if (element.localName === tag && !element.closest("figure")) {
    media = element as HTMLElementTagNameMap[Tag];
  } else {
    return undefined;
  }

  if (!media) {
    return undefined;
  }

  const url = parseMediaUrl(media, figure);
  if (!url) {
    return undefined;
  }

  return { media, url, caption: parsedFigure?.caption };
}
