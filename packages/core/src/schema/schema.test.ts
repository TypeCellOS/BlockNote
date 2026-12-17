import { describe, expect, expectTypeOf } from "vite-plus/test";

import { BlockNoteSchema } from "../blocks/BlockNoteSchema.js";
import {
  defaultBlockSpecs,
  defaultInlineContentSpecs,
  defaultStyleSpecs,
} from "../blocks/defaultBlocks.js";
import { createExtension } from "../editor/BlockNoteExtension.js";
import { createBlockSpec } from "./blocks/createSpec.js";
import { createInlineContentSpec } from "./inlineContent/createSpec.js";
import { createStyleSpec } from "./styles/createSpec.js";

// A block spec that registers an editor extension, like
// `@blocknote/xl-multi-column`'s `ColumnBlock` does with its drop handler.
const CustomBlockExtension = createExtension(() => ({
  key: "customBlockExtension",
}));

const createCustomBlockSpec = createBlockSpec(
  { type: "customBlock", propSchema: {}, content: "none" },
  { render: () => ({ dom: document.createElement("div") }) },
  [CustomBlockExtension()],
);

const customInlineContent = createInlineContentSpec(
  { type: "customInlineContent", propSchema: {}, content: "none" },
  { render: () => ({ dom: document.createElement("span") }) },
);

const customStyle = createStyleSpec(
  { type: "customStyle", propSchema: "boolean" },
  { render: () => ({ dom: document.createElement("span") }) },
);

describe("CustomBlockNoteSchema.except", () => {
  it("keeps all specs when a removal would break a layout", () => {
    const renderFrame = () => {
      throw new Error("No editor is mounted");
    };
    const panel = createBlockSpec(
      { type: "panel", propSchema: {}, content: "none", layoutOnly: true },
      { renderFrame },
    )();
    const group = createBlockSpec(
      {
        type: "group",
        propSchema: {},
        content: "none",
        layoutOnly: true,
        children: { allow: ["panel"] },
      },
      { renderFrame },
    )();
    const schema = BlockNoteSchema.create().extend({
      blockSpecs: { group, panel },
      inlineContentSpecs: { customInlineContent },
    });
    expect(() =>
      schema.except({
        blockSpecs: ["panel"],
        inlineContentSpecs: ["customInlineContent"],
        styleSpecs: ["bold"],
      }),
    ).toThrow(/panel/);

    schema.except({ blockSpecs: ["group"] });
    expect(schema.blockSpecs).toHaveProperty("panel");
    expect(schema.inlineContentSpecs).toHaveProperty("customInlineContent");
    expect(schema.styleSpecs).toHaveProperty("bold");
  });

  it("removes specs and their extensions in place without mutating caller-owned maps", async ({
    setupEditor,
  }) => {
    const defaults = BlockNoteSchema.create();
    const specs = {
      blockSpecs: {
        ...defaultBlockSpecs,
        customBlock: createCustomBlockSpec(),
      } as const,
      inlineContentSpecs: { ...defaultInlineContentSpecs, customInlineContent },
      styleSpecs: { ...defaultStyleSpecs, customStyle },
    };
    const source = BlockNoteSchema.create(specs);
    const schema = source.except({
      blockSpecs: ["customBlock", "table"],
      inlineContentSpecs: ["customInlineContent"],
      styleSpecs: ["customStyle", "bold"] as const,
    });

    expectTypeOf(schema.blockSchema).toEqualTypeOf<
      Omit<typeof defaults.blockSchema, "table">
    >();
    expectTypeOf(schema.inlineContentSchema).toEqualTypeOf<
      typeof defaults.inlineContentSchema
    >();
    expectTypeOf(schema.styleSchema).toEqualTypeOf<
      Omit<typeof defaults.styleSchema, "bold">
    >();
    type Removable = Parameters<typeof schema.except>[0];
    expectTypeOf<Removable["blockSpecs"]>().toEqualTypeOf<
      readonly (keyof typeof schema.blockSchema)[] | undefined
    >();
    expectTypeOf<Removable["inlineContentSpecs"]>().toEqualTypeOf<
      readonly never[] | undefined
    >();
    expectTypeOf<Removable["styleSpecs"]>().toEqualTypeOf<
      readonly (keyof typeof schema.styleSchema)[] | undefined
    >();

    expect(schema).toBe(source);
    expect(specs.blockSpecs).toHaveProperty("customBlock");
    expect(specs.inlineContentSpecs).toHaveProperty("customInlineContent");
    expect(specs.styleSpecs).toHaveProperty("customStyle");
    expect(schema.blockSpecs).not.toHaveProperty("table");
    expect(schema.inlineContentSpecs).not.toHaveProperty("customInlineContent");
    expect(schema.styleSpecs).not.toHaveProperty("bold");
    const { editor } = await setupEditor({ schema });
    expect(editor.getExtension(CustomBlockExtension)).toBeUndefined();
  });
});

describe("CustomBlockNoteSchema.extend", () => {
  it("does not mutate the default specs shared by every default schema", () => {
    const extended = BlockNoteSchema.create().extend({
      blockSpecs: { customBlock: createCustomBlockSpec() },
      inlineContentSpecs: { customInlineContent },
      styleSpecs: { customStyle },
    });

    // The extended schema has the added specs...
    expect(extended.blockSchema).toHaveProperty("customBlock");
    expect(extended.inlineContentSchema).toHaveProperty("customInlineContent");
    expect(extended.styleSchema).toHaveProperty("customStyle");

    // ...the module-level defaults it was created from are untouched...
    expect(defaultBlockSpecs).not.toHaveProperty("customBlock");
    expect(defaultInlineContentSpecs).not.toHaveProperty("customInlineContent");
    expect(defaultStyleSpecs).not.toHaveProperty("customStyle");

    // ...so a default schema created afterwards doesn't inherit them.
    const fresh = BlockNoteSchema.create();
    expect(fresh.blockSchema).not.toHaveProperty("customBlock");
    expect(fresh.inlineContentSchema).not.toHaveProperty("customInlineContent");
    expect(fresh.styleSchema).not.toHaveProperty("customStyle");
  });

  it("does not mutate the spec objects passed to `create`", () => {
    const blockSpecs = { paragraph: defaultBlockSpecs.paragraph };

    BlockNoteSchema.create({ blockSpecs }).extend({
      blockSpecs: { customBlock: createCustomBlockSpec() },
    });

    expect(Object.keys(blockSpecs)).toEqual(["paragraph"]);
  });

  it("keeps an extended schema's blocks and their extensions out of later default-schema editors", async ({
    setupEditor,
  }) => {
    // Regression: extending a default schema used to write the added block
    // specs into the shared default specs, so every editor created afterwards
    // without an explicit schema silently got the extra block types - and the
    // editor extensions they register (e.g. multi-column's drop handler).
    const { editor: extendedEditor } = await setupEditor({
      schema: BlockNoteSchema.create().extend({
        blockSpecs: { customBlock: createCustomBlockSpec() },
      }),
    });
    expect(extendedEditor.getExtension(CustomBlockExtension)).toBeDefined();

    const { editor: defaultEditor } = await setupEditor();
    expect(defaultEditor.schema.blockSchema).not.toHaveProperty("customBlock");
    expect(defaultEditor.pmSchema.nodes).not.toHaveProperty("customBlock");
    expect(defaultEditor.getExtension(CustomBlockExtension)).toBeUndefined();
  });
});
