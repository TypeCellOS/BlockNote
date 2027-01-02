import { BlockNoteSchema, createExtension } from "@blocknote/core";
import { describe, expect, vi } from "vite-plus/test";

import { createReactMathBlockSpec } from "../../block/createReactMathBlockSpec.js";
import { createReactInlineMathSpec } from "../../inlineContent/createReactMathInlineContentSpec.js";
import type { MathRenderer } from "../MathRenderExtension.js";

describe("math external HTML export", () => {
  it("uses the editor's math renderer for block and inline math", async ({
    setupEditor,
  }) => {
    const render = vi.fn<MathRenderer["render"]>((latex) => ({
      htmlString: `<math><semantics><mrow data-custom="true"><mi>${latex}</mi></mrow><annotation encoding="application/x-tex">${latex}</annotation></semantics></math>`,
      error: undefined,
    }));
    const schema = BlockNoteSchema.create().extend({
      blockSpecs: { mathBlock: createReactMathBlockSpec() },
      inlineContentSpecs: { math: createReactInlineMathSpec() },
    });
    const { editor } = await setupEditor({
      mountType: false,
      schema,
      extensions: [createExtension({ key: "math-render", render })],
    });

    const html = editor.blocksToHTMLLossy([
      { type: "mathBlock", content: "x^2" },
      {
        type: "paragraph",
        content: [{ type: "math", content: "y_1" }],
      },
    ]);

    expect(render).toHaveBeenCalledWith("x^2", false, true);
    expect(render).toHaveBeenCalledWith("y_1", true, true);
    expect(html).toContain('data-custom="true"');
    expect(html).toContain(
      '<annotation encoding="application/x-tex">x^2</annotation>',
    );
    expect(html).toContain(
      '<annotation encoding="application/x-tex">y_1</annotation>',
    );
  });

  it("falls back to KaTeX when a custom renderer omits the TeX annotation", async ({
    setupEditor,
  }) => {
    const render = vi.fn<MathRenderer["render"]>(() => ({
      htmlString: '<span class="preview-only">x^2</span>',
      error: undefined,
    }));
    const schema = BlockNoteSchema.create().extend({
      blockSpecs: { mathBlock: createReactMathBlockSpec() },
    });
    const { editor } = await setupEditor({
      mountType: false,
      schema,
      extensions: [createExtension({ key: "math-render", render })],
    });

    const html = editor.blocksToHTMLLossy([
      { type: "mathBlock", content: "x^2" },
    ]);

    expect(render).toHaveBeenCalledWith("x^2", false, true);
    expect(html).toContain("<msup>");
    expect(html).toContain(
      '<annotation encoding="application/x-tex">x^2</annotation>',
    );
  });

  it("preserves custom renderer errors without falling back to KaTeX", async ({
    setupEditor,
  }) => {
    const render = vi.fn<MathRenderer["render"]>(() => ({
      htmlString: "",
      error: "Disallowed expression",
    }));
    const schema = BlockNoteSchema.create().extend({
      blockSpecs: { mathBlock: createReactMathBlockSpec() },
    });
    const { editor } = await setupEditor({
      mountType: false,
      schema,
      extensions: [createExtension({ key: "math-render", render })],
    });

    const html = editor.blocksToHTMLLossy([
      { type: "mathBlock", content: "x^2" },
    ]);

    expect(render).toHaveBeenCalledWith("x^2", false, true);
    expect(html).toContain("<merror><mtext>x^2</mtext></merror>");
    expect(html).toContain(
      '<annotation encoding="application/x-tex">x^2</annotation>',
    );
  });
});
