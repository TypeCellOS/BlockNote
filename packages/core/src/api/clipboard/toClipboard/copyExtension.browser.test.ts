import { Mark } from "@tiptap/core";
import { NodeSelection, TextSelection } from "prosemirror-state";
import { describe, expect } from "vite-plus/test";

import { createExtension } from "../../../editor/BlockNoteExtension.js";
import { BLOCK_LEVEL_SUGGESTION_GROUP } from "../../../pm-nodes/suggestionMarks.js";
import {
  BlockNoteSchema,
  createInlineContentSpec,
  defaultInlineContentSpecs,
} from "../../../index.js";
import { selectedFragmentToHTML } from "./copyExtension.js";

describe("selectedFragmentToHTML", () => {
  it.for(["comment", "insertion", "deletion", "modification", "custom"])(
    "strips ignored %s marks while preserving content, formatting, and the source",
    async (name, { setupEditor }) => {
      const annotation = Mark.create({
        name,
        group: BLOCK_LEVEL_SUGGESTION_GROUP,
        renderHTML() {
          return ["span", { "data-annotation": name }, 0];
        },
        extendMarkSchema(extension) {
          return extension.name === name ? { blocknoteIgnore: true } : {};
        },
      });
      const { editor } = await setupEditor({
        mountType: "dom",
        initialContent: [
          {
            type: "paragraph",
            content: [
              {
                type: "link",
                href: "https://example.com",
                content: [
                  { type: "text", text: "Hello", styles: { bold: true } },
                ],
              },
            ],
          },
        ],
        trailingBlock: false,
        extensions: [
          createExtension({
            key: "test-annotation",
            tiptapExtensions: [annotation],
          }),
        ],
      });
      editor.transact((tr) => {
        const mark = editor.pmSchema.marks[name].create();
        tr.addMark(3, 8, mark);
        tr.addNodeMark(2, mark);
      });

      // Exercise both an open text slice and a complete block with nested marks.
      for (const selection of [
        TextSelection.create(editor.prosemirrorState.doc, 3, 8),
        NodeSelection.create(editor.prosemirrorState.doc, 1),
      ]) {
        editor.transact((tr) => tr.setSelection(selection));
        const before = editor.prosemirrorState.doc.toJSON();
        const { clipboardHTML, externalHTML, markdown } =
          selectedFragmentToHTML(editor.prosemirrorView, editor);

        for (const html of [clipboardHTML, externalHTML]) {
          expect(html).toContain("Hello");
          expect(html).toContain("https://example.com");
          expect(html).toMatch(/<(strong|b)[ >]/);
          expect(html).not.toContain("data-annotation");
        }
        expect(markdown).toContain("Hello");
        expect(editor.prosemirrorState.doc.toJSON()).toEqual(before);
      }
    },
  );

  it("keeps line breaks in plain text copied from within a single block", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: "dom",
      initialContent: [
        {
          type: "paragraph",
          content: "hello\nworld\n\nagain",
        },
      ],
      trailingBlock: false,
    });

    const doc = editor.prosemirrorState.doc;
    editor.transact((tr) =>
      tr.setSelection(TextSelection.create(doc, 3, doc.content.size - 3)),
    );

    const { externalHTML, markdown } = selectedFragmentToHTML(
      editor.prosemirrorView,
      editor,
    );

    expect(externalHTML).toBe("hello<br>world<br><br>again");
    expect(markdown).toBe("hello\nworld\n\nagain\n");
  });

  it("keeps an inline link on the same line as its surrounding text", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: "dom",
      initialContent: [
        {
          type: "paragraph",
          content: [
            "see ",
            {
              type: "link",
              href: "https://example.com",
              content: "link",
            },
            " here",
          ],
        },
      ],
      trailingBlock: false,
    });

    const doc = editor.prosemirrorState.doc;
    editor.transact((tr) =>
      tr.setSelection(TextSelection.create(doc, 3, doc.content.size - 3)),
    );

    const { markdown } = selectedFragmentToHTML(editor.prosemirrorView, editor);

    expect(markdown).toBe("see [link](https://example.com) here\n");
  });

  it("keeps a bare URL link on the same line without redundant markdown brackets", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: "dom",
      initialContent: [
        {
          type: "paragraph",
          content: [
            "visit ",
            {
              type: "link",
              href: "https://example.com",
              content: "https://example.com",
            },
            " now",
          ],
        },
      ],
      trailingBlock: false,
    });

    const doc = editor.prosemirrorState.doc;
    editor.transact((tr) =>
      tr.setSelection(TextSelection.create(doc, 3, doc.content.size - 3)),
    );

    const { markdown } = selectedFragmentToHTML(editor.prosemirrorView, editor);

    expect(markdown).toBe("visit https://example.com now\n");
  });

  it("keeps line breaks and inline links together while preserving plain styled text", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: "dom",
      initialContent: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "First ", styles: {} },
            { type: "text", text: "italic", styles: { italic: true } },
            "\nsee ",
            {
              type: "link",
              href: "https://example.com",
              content: "link",
            },
            " here",
          ],
        },
      ],
      trailingBlock: false,
    });

    const doc = editor.prosemirrorState.doc;
    editor.transact((tr) =>
      tr.setSelection(TextSelection.create(doc, 3, doc.content.size - 3)),
    );

    const { markdown } = selectedFragmentToHTML(editor.prosemirrorView, editor);

    expect(markdown).toBe(
      "First italic\nsee [link](https://example.com) here\n",
    );
  });

  it("escapes markdown punctuation in labeled inline links", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: "dom",
      initialContent: [
        {
          type: "paragraph",
          content: [
            "see ",
            {
              type: "link",
              href: "https://example.com",
              content: "a]b",
            },
            " here",
          ],
        },
      ],
      trailingBlock: false,
    });

    const doc = editor.prosemirrorState.doc;
    editor.transact((tr) =>
      tr.setSelection(TextSelection.create(doc, 3, doc.content.size - 3)),
    );

    const { markdown } = selectedFragmentToHTML(editor.prosemirrorView, editor);

    expect(markdown).toBe("see [a\\]b](https://example.com) here\n");
  });

  it("emits inline math LaTeX source once without duplicating MathML text", async ({
    setupEditor,
  }) => {
    const inlineMath = createInlineContentSpec(
      {
        type: "inlineMath",
        propSchema: {
          latex: { default: "" },
        },
        content: "none",
      },
      {
        render: (inlineContent) => {
          const dom = document.createElement("span");
          dom.textContent = inlineContent.props.latex;
          return { dom };
        },
        toExternalHTML: (inlineContent) => {
          const math = document.createElementNS(
            "http://www.w3.org/1998/Math/MathML",
            "math",
          );
          const semantics = document.createElementNS(
            "http://www.w3.org/1998/Math/MathML",
            "semantics",
          );
          const mrow = document.createElementNS(
            "http://www.w3.org/1998/Math/MathML",
            "mrow",
          );
          mrow.textContent = "x2";
          const annotation = document.createElementNS(
            "http://www.w3.org/1998/Math/MathML",
            "annotation",
          );
          annotation.setAttribute("encoding", "application/x-tex");
          annotation.textContent = inlineContent.props.latex;
          semantics.append(mrow, annotation);
          math.append(semantics);
          const fragment = document.createDocumentFragment();
          fragment.append(math);
          return { dom: fragment };
        },
      },
    );

    const schema = BlockNoteSchema.create({
      inlineContentSpecs: {
        ...defaultInlineContentSpecs,
        inlineMath,
      },
    });

    const { editor } = await setupEditor({
      mountType: "dom",
      schema,
      initialContent: [
        {
          type: "paragraph",
          content: [
            "formula ",
            { type: "inlineMath", props: { latex: "x^2" } },
            " end",
          ],
        },
      ],
      trailingBlock: false,
    });

    const doc = editor.prosemirrorState.doc;
    editor.transact((tr) =>
      tr.setSelection(TextSelection.create(doc, 3, doc.content.size - 3)),
    );

    const { markdown } = selectedFragmentToHTML(editor.prosemirrorView, editor);

    expect(markdown).toBe("formula $x^2$ end\n");
  });

  it("preserves custom inline images in plain text copied from within a single block", async ({
    setupEditor,
  }) => {
    const inlineImage = createInlineContentSpec(
      {
        type: "inlineImage",
        propSchema: {
          src: { default: "" },
          alt: { default: "" },
        },
        content: "none",
      },
      {
        render: (inlineContent) => {
          const img = document.createElement("img");
          img.src = inlineContent.props.src;
          img.alt = inlineContent.props.alt;
          return { dom: img };
        },
        toExternalHTML: (inlineContent) => {
          const img = document.createElement("img");
          img.src = inlineContent.props.src;
          img.alt = inlineContent.props.alt;
          return { dom: img };
        },
      },
    );

    const schema = BlockNoteSchema.create({
      inlineContentSpecs: {
        ...defaultInlineContentSpecs,
        inlineImage,
      },
    });

    const { editor } = await setupEditor({
      mountType: "dom",
      schema,
      initialContent: [
        {
          type: "paragraph",
          content: [
            "before ",
            {
              type: "inlineImage",
              props: { src: "https://example.com/logo.png", alt: "Logo" },
            },
            " after",
          ],
        },
      ],
      trailingBlock: false,
    });

    const doc = editor.prosemirrorState.doc;
    editor.transact((tr) =>
      tr.setSelection(TextSelection.create(doc, 3, doc.content.size - 3)),
    );

    const { markdown } = selectedFragmentToHTML(editor.prosemirrorView, editor);

    expect(markdown).toBe(
      "before ![Logo](https://example.com/logo.png) after\n",
    );
  });
});
