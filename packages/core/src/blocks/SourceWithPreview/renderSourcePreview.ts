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
  const wrapper = doc.createElement(inline ? "span" : "div");
  wrapper.className = sourcePreviewClassName;
  wrapper.dataset.open = "false";
  const container = doc.createElement(inline ? "span" : "div");
  container.className = sourcePreviewContainerClassName;
  container.contentEditable = "false";
  container.appendChild(content);
  wrapper.appendChild(container);
  if (inline) {
    const section = doc.createElement("span");
    section.className = "bn-inline-content-section";
    section.appendChild(wrapper);
    return section;
  }
  return wrapper;
}
