import blockCss from "./Block.css?raw";

import { describe, expect } from "vite-plus/test";

function mountInShadow(html: string, onTestFinished: (fn: () => void) => void) {
  const host = document.createElement("div");
  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = blockCss;
  const container = document.createElement("div");
  container.innerHTML = html;
  shadow.append(style, container);
  document.body.append(host);
  onTestFinished(() => host.remove());
  return container;
}

describe("Block.css", () => {
  it("isolates source popup typography from enclosing headings and inline styles", ({
    onTestFinished,
  }) => {
    const root = mountInShadow(
      '<div class="bn-container">' +
        '<div class="bn-block-content" data-content-type="heading" data-level="1">' +
        '<h1 class="bn-inline-content"><em>' +
        '<span class="bn-inline-content-section">' +
        '<span class="bn-preview-with-source-popup" data-open="true">' +
        '<div class="bn-source-block-popup">x^2</div>' +
        "</span></span></em></h1></div></div>",
      onTestFinished,
    );

    const popup = root.querySelector<HTMLElement>(".bn-source-block-popup")!;
    const style = getComputedStyle(popup);
    expect(style.fontSize).toBe("16px");
    expect(style.fontStyle).toBe("normal");
    expect(style.fontWeight).toBe("400");
  });

  it("limits block marker and indent guide pseudo-element transitions to changing properties", ({
    onTestFinished,
  }) => {
    const root = mountInShadow(
      '<div class="bn-block-group"><div class="bn-block-outer"><div class="bn-block">' +
        '<div class="bn-block-content"></div>' +
        '<div class="bn-block-group"><div class="bn-block-outer"><div class="bn-block">' +
        '<div class="bn-block-content"></div>' +
        "</div></div></div></div></div></div>",
      onTestFinished,
    );

    const content = root.querySelector<HTMLElement>(".bn-block-content")!;
    const nestedOuter = root.querySelector<HTMLElement>(
      ".bn-block-group .bn-block-group .bn-block-outer",
    )!;

    expect(getComputedStyle(content, "::before").transitionProperty).toBe(
      "min-width, padding-inline-end",
    );
    expect(getComputedStyle(nestedOuter, "::before").transitionProperty).toBe(
      "height",
    );
  });
});
