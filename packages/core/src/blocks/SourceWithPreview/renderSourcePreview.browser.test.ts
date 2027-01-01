import { describe, expect } from "vite-plus/test";
import {
  BlockNoteSchema,
  createBlockConfig,
  createBlockSpec,
  createInlineContentSpec,
  plainContentToString,
  renderSourcePreviewDOM,
  sourcePreviewClassName,
  sourcePreviewContainerClassName,
} from "../../index.js";

describe("renderSourcePreviewDOM", () => {
  it("wraps block previews with the shared preview classes", () => {
    const content = document.createElement("figure");
    content.textContent = "Preview";

    const dom = renderSourcePreviewDOM({ content });

    expect(dom.tagName).toBe("DIV");
    expect(dom.className).toBe(sourcePreviewClassName);
    expect(dom.dataset.open).toBe("false");
    const container = dom.firstElementChild as HTMLElement;
    expect(container.tagName).toBe("DIV");
    expect(container.className).toBe(sourcePreviewContainerClassName);
    expect(container.getAttribute("contenteditable")).toBe("false");
    expect(container.firstElementChild).toBe(content);
  });

  it("wraps inline previews in a span inline-content section", () => {
    const content = document.createElement("span");
    content.textContent = "x^2";

    const dom = renderSourcePreviewDOM({ inline: true, content });

    expect(dom.tagName).toBe("SPAN");
    expect(dom.className).toBe("bn-inline-content-section");
    const wrapper = dom.firstElementChild as HTMLElement;
    expect(wrapper.tagName).toBe("SPAN");
    expect(wrapper.className).toBe(sourcePreviewClassName);
    expect(wrapper.dataset.open).toBe("false");
    const container = wrapper.firstElementChild as HTMLElement;
    expect(container.tagName).toBe("SPAN");
    expect(container.className).toBe(sourcePreviewContainerClassName);
    expect(container.getAttribute("contenteditable")).toBe("false");
    expect(container.firstElementChild).toBe(content);
  });

  it("renders static block and inline specs in blocksToFullHTML", async ({
    setupEditor,
  }) => {
    const createPreviewBlock = createBlockSpec(
      createBlockConfig(
        () =>
          ({
            type: "previewBlock" as const,
            propSchema: {},
            content: "plain" as const,
          }) as const,
      ),
      {
        render: (block) => {
          const el = document.createElement("output");
          el.textContent = plainContentToString(block.content);
          return { dom: renderSourcePreviewDOM({ content: el }) };
        },
      },
    );
    const previewInlineSpec = createInlineContentSpec(
      {
        type: "previewInline",
        propSchema: {},
        content: "plain",
      },
      {
        render: (node) => {
          const el = document.createElement("output");
          el.textContent = node.content;
          return { dom: renderSourcePreviewDOM({ inline: true, content: el }) };
        },
      },
    );
    const schema = BlockNoteSchema.create().extend({
      blockSpecs: { previewBlock: createPreviewBlock() },
      inlineContentSpecs: { previewInline: previewInlineSpec },
    });
    const { editor } = await setupEditor({ mountType: false, schema });

    const html = editor.blocksToFullHTML([
      { type: "previewBlock", content: "block-src" },
      {
        type: "paragraph",
        content: [{ type: "previewInline", content: "inline-src" }],
      },
    ]);

    const root = document.createElement("div");
    root.innerHTML = html;
    expect(
      root.querySelector(
        `[data-content-type="previewBlock"] .${sourcePreviewClassName}[data-open="false"] > .${sourcePreviewContainerClassName} > output`,
      )?.textContent,
    ).toBe("block-src");
    expect(
      root.querySelector(
        `span.bn-inline-content-section[data-inline-content-type="previewInline"] > span.${sourcePreviewClassName}[data-open="false"] > span.${sourcePreviewContainerClassName} > output`,
      )?.textContent,
    ).toBe("inline-src");
  });
});
