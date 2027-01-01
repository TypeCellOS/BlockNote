import { Node as TiptapNode } from "@tiptap/pm/model";
import { Node, Schema } from "prosemirror-model";
import { AttrStep } from "prosemirror-transform";
import { expect } from "vite-plus/test";

it("shares a compatible model across direct and Tiptap ProseMirror imports", () => {
  // Fresh resolution must be able to load transform's imports from model.
  // In particular, transform 1.13.1 needs model 1.26.0's ValidationError.
  expect(TiptapNode).toBe(Node);

  const schema = new Schema({
    nodes: {
      doc: { content: "paragraph+" },
      paragraph: {
        content: "text*",
        attrs: { alignment: { default: "left" } },
      },
      text: {},
    },
  });
  const doc = schema.node("doc", null, [
    schema.node("paragraph", null, [schema.text("Content")]),
  ]);

  const result = new AttrStep(0, "alignment", "right").apply(doc);

  expect(result.failed).toBeNull();
  expect(result.doc?.firstChild?.attrs.alignment).toBe("right");
  expect(result.doc?.textContent).toBe("Content");
});
