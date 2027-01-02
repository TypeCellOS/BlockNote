import { describe, expect } from "vite-plus/test";
import { BlockNoteSchema } from "../../../../blocks/BlockNoteSchema.js";
import {
  createBlockConfig,
  createBlockSpec,
} from "../../../../schema/index.js";
import { detachedDoc } from "../../../../util/detachedDoc.js";
import { moveBlockMathOutOfText, moveImagesOutOfText } from "./imagesInText.js";

const createTestMathBlockSpec = createBlockSpec(
  createBlockConfig(
    () =>
      ({
        type: "mathBlock" as const,
        propSchema: {},
        content: "plain" as const,
      }) as const,
  ),
  {
    parse: (el) =>
      el.nodeName.toLowerCase() === "math" &&
      el.getAttribute("display") === "block"
        ? {}
        : undefined,
    render: () => {
      const dom = document.createElement("div");
      return { dom, contentDOM: dom };
    },
  },
);

describe("moveImagesOutOfText", () => {
  it("splits one paragraph around two images and keeps a trailing image-only mention", () => {
    const mention =
      '<span data-inline-content-type="mention"><img src="avatar.png"></span>';
    const root = detachedDoc().createElement("div");
    root.innerHTML =
      `<p>Before <img src="one.png"> <strong>Between</strong> ` +
      `<img src="two.png"> ${mention}</p>`;

    moveImagesOutOfText(root);

    expect(Array.from(root.children, (child) => child.outerHTML)).toEqual([
      "<p>Before</p>",
      '<img src="one.png">',
      "<p><strong>Between</strong></p>",
      '<img src="two.png">',
      `<p>${mention}</p>`,
    ]);
  });
});

describe("display math in text blocks", () => {
  it("splits paragraphs around display math when mathBlock is in the schema", async ({
    setupEditor,
  }) => {
    const schema = BlockNoteSchema.create().extend({
      blockSpecs: { mathBlock: createTestMathBlockSpec() },
    });
    const { editor } = await setupEditor({ mountType: false, schema });

    const blocks = editor.tryParseHTMLToBlocks(
      '<p>Before <math display="block">x^2</math> <strong>After</strong></p>',
    );

    expect(blocks).toMatchObject([
      { type: "paragraph", content: [{ text: "Before" }] },
      { type: "mathBlock", content: [{ text: "x^2" }] },
      {
        type: "paragraph",
        content: [{ text: "After", styles: { bold: true } }],
      },
    ]);
  });

  it("keeps paragraphs intact when mathBlock is not in the schema", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({ mountType: false });

    const blocks = editor.tryParseHTMLToBlocks(
      '<p>Before <math display="block">x^2</math> After</p>',
    );

    expect(blocks).toMatchObject([
      { type: "paragraph", content: [{ text: "Before x^2 After" }] },
    ]);
  });

  it("leaves inline math and display math inside table cells in place", () => {
    const root = detachedDoc().createElement("div");
    root.innerHTML =
      '<p>Inline <math display="inline">x</math></p>' +
      '<table><tbody><tr><td><p><math display="block">y</math></p></td></tr></tbody></table>';

    moveBlockMathOutOfText(root);

    expect(Array.from(root.children, (child) => child.outerHTML)).toEqual([
      '<p>Inline <math display="inline">x</math></p>',
      '<table><tbody><tr><td><p><math display="block">y</math></p></td></tr></tbody></table>',
    ]);
  });
});
