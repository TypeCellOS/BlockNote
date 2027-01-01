export const sourcePreviewClassName = "bn-preview-with-source-popup";
export const sourcePreviewContainerClassName = "bn-preview-container";

export type RenderSourcePreviewOptions = {
  inline?: boolean;
  content: Element | Text | DocumentFragment;
};

export function renderSourcePreviewDOM(
  options: RenderSourcePreviewOptions,
): HTMLElement {
  const { inline = false, content } = options;
  const doc = content.ownerDocument;
  const html = "http://www.w3.org/1999/xhtml";
  const tag = inline ? "span" : "div";
  const wrapper = doc.createElementNS(html, tag);
  wrapper.className = sourcePreviewClassName;
  wrapper.dataset.open = "false";
  const container = doc.createElementNS(html, tag);
  container.className = sourcePreviewContainerClassName;
  container.contentEditable = "false";
  container.appendChild(content);
  wrapper.appendChild(container);
  if (inline) {
    const section = doc.createElementNS(html, "span");
    section.className = "bn-inline-content-section";
    section.appendChild(wrapper);
    return section;
  }
  return wrapper;
}
