import { BlockNoteEditor } from "../editor/BlockNoteEditor.js";
import { sortByDependencies } from "../util/topo-sort.js";
import {
  BlockNoDefaults,
  BlockSchema,
  BlockSpecs,
  InlineContentConfig,
  InlineContentSchema,
  InlineContentSpec,
  InlineContentSpecs,
  LooseBlockSpec,
  PartialBlockNoDefaults,
  StyleSchema,
  StyleSpecs,
  addNodeAndExtensionsToSpec,
  getInlineContentSchemaFromSpecs,
  getStyleSchemaFromSpecs,
} from "./index.js";
import { validateChildrenConfigs } from "./blocks/validateChildren.js";

function removeUndefined<T extends Record<string, any> | undefined>(obj: T): T {
  if (!obj) {
    return obj;
  }
  return Object.fromEntries(
    Object.entries(obj).filter(([, value]) => value !== undefined),
  ) as T;
}

type SchemaSpecs = {
  blockSpecs: BlockSpecs;
  inlineContentSpecs: InlineContentSpecs;
  styleSpecs: StyleSpecs;
};

type InitializedBlockSpecs<BSchema extends BlockSchema> = {
  [K in keyof BSchema]: K extends string
    ? LooseBlockSpec<K, BSchema[K]["propSchema"], BSchema[K]["content"]>
    : never;
};

export class CustomBlockNoteSchema<
  BSchema extends BlockSchema,
  ISchema extends InlineContentSchema,
  SSchema extends StyleSchema,
> {
  // Helper so that you can use typeof schema.BlockNoteEditor
  public readonly BlockNoteEditor: BlockNoteEditor<BSchema, ISchema, SSchema> =
    "only for types" as any;

  public readonly Block: BlockNoDefaults<BSchema, ISchema, SSchema> =
    "only for types" as any;

  public readonly PartialBlock: PartialBlockNoDefaults<
    BSchema,
    ISchema,
    SSchema
  > = "only for types" as any;

  public inlineContentSpecs: InlineContentSpecs;
  public styleSpecs: StyleSpecs;
  public blockSpecs: InitializedBlockSpecs<BSchema>;

  public blockSchema: BSchema;
  public inlineContentSchema: ISchema;
  public styleSchema: SSchema;

  private readonly opts: SchemaSpecs;

  constructor(opts: SchemaSpecs) {
    // Keep defaults and caller-owned maps isolated while sharing individual specs.
    this.opts = {
      blockSpecs: { ...opts.blockSpecs },
      inlineContentSpecs: { ...opts.inlineContentSpecs },
      styleSpecs: { ...opts.styleSpecs },
    };
    const {
      blockSpecs,
      inlineContentSpecs,
      styleSpecs,
      blockSchema,
      inlineContentSchema,
      styleSchema,
    } = this.init(this.opts);
    this.blockSpecs = blockSpecs;
    this.styleSpecs = styleSpecs;
    this.styleSchema = styleSchema;
    this.inlineContentSpecs = inlineContentSpecs;
    this.blockSchema = blockSchema;
    this.inlineContentSchema = inlineContentSchema;
  }

  private init(specs: SchemaSpecs): {
    blockSpecs: InitializedBlockSpecs<BSchema>;
    blockSchema: BSchema;
    inlineContentSpecs: InlineContentSpecs;
    styleSpecs: StyleSpecs;
    inlineContentSchema: ISchema;
    styleSchema: SSchema;
  } {
    const getPriority = sortByDependencies(
      Object.entries({
        ...specs.blockSpecs,
        ...specs.inlineContentSpecs,
        ...specs.styleSpecs,
      }).map(([key, val]) => ({
        key: key,
        runsBefore: val.implementation?.runsBefore ?? [],
      })),
    );

    // Validation runs before the nodes are built, so the misconfigurations
    // ProseMirror cannot report on its own surface as clear errors.
    validateChildrenConfigs(specs.blockSpecs);

    const blockSpecs = Object.fromEntries(
      Object.entries(specs.blockSpecs).map(([key, blockSpec]) => {
        return [
          key,
          addNodeAndExtensionsToSpec(
            blockSpec.config,
            blockSpec.implementation,
            blockSpec.extensions,
            getPriority(key),
          ),
        ];
      }),
    ) as InitializedBlockSpecs<BSchema>;

    const inlineContentSpecs = Object.fromEntries(
      Object.entries(specs.inlineContentSpecs).map(
        ([key, inlineContentSpec]) => {
          // Case for text and links.
          if (typeof inlineContentSpec.config !== "object") {
            return [key, inlineContentSpec];
          }

          return [
            key,
            {
              ...inlineContentSpec,
              implementation: {
                ...inlineContentSpec.implementation,
                node: inlineContentSpec.implementation?.node.extend({
                  priority: getPriority(key),
                }),
              },
            },
          ];
        },
      ),
    ) as InlineContentSpecs;

    const styleSpecs = Object.fromEntries(
      Object.entries(specs.styleSpecs).map(([key, styleSpec]) => [
        key,
        {
          ...styleSpec,
          implementation: {
            ...styleSpec.implementation,
            mark: styleSpec.implementation?.mark.extend({
              priority: getPriority(key),
            }),
          },
        },
      ]),
    ) as StyleSpecs;

    return {
      blockSpecs,
      blockSchema: Object.fromEntries(
        Object.entries(blockSpecs).map(([key, blockDef]) => {
          return [key, blockDef.config];
        }),
      ) as any,
      inlineContentSpecs: removeUndefined(inlineContentSpecs),
      styleSpecs: removeUndefined(styleSpecs),
      inlineContentSchema: getInlineContentSchemaFromSpecs(
        inlineContentSpecs,
      ) as any,
      styleSchema: getStyleSchemaFromSpecs(styleSpecs) as any,
    };
  }

  private update(specs: SchemaSpecs) {
    // A rejected change must not leak into the next builder call.
    const initialized = this.init(specs);
    Object.assign(this.opts, specs);
    Object.assign(this, initialized);
  }

  /**
   * Removes the named specs in place. Use the returned schema for its narrowed types.
   * The built-in `text` and `link` inline specs are required.
   */
  public except<
    BlockName extends keyof BSchema & string = never,
    InlineName extends Exclude<keyof ISchema & string, "text" | "link"> = never,
    StyleName extends keyof SSchema & string = never,
  >(opts: {
    blockSpecs?: readonly BlockName[];
    inlineContentSpecs?: readonly InlineName[];
    styleSpecs?: readonly StyleName[];
  }) {
    function without<T extends object>(specs: T, names?: readonly string[]) {
      if (!names?.length) {
        return specs;
      }
      const next = { ...specs };
      for (const name of names) {
        Reflect.deleteProperty(next, name);
      }
      return next;
    }
    this.update({
      blockSpecs: without(this.opts.blockSpecs, opts.blockSpecs),
      inlineContentSpecs: without(
        this.opts.inlineContentSpecs,
        opts.inlineContentSpecs,
      ),
      styleSpecs: without(this.opts.styleSpecs, opts.styleSpecs),
    });
    return this as CustomBlockNoteSchema<
      Omit<BSchema, BlockName>,
      Omit<ISchema, InlineName>,
      Omit<SSchema, StyleName>
    >;
  }

  /**
   * Adds additional block specs to the current schema in a builder pattern.
   * This method allows extending the schema after it has been created.
   *
   * @param additionalBlockSpecs - Additional block specs to add to the schema
   * @returns The current schema instance for chaining
   */
  public extend<
    AdditionalBlockSpecs extends BlockSpecs = Record<string, never>,
    AdditionalInlineContentSpecs extends Record<
      string,
      InlineContentSpec<InlineContentConfig>
    > = Record<string, never>,
    AdditionalStyleSpecs extends StyleSpecs = Record<string, never>,
  >(opts: {
    blockSpecs?: AdditionalBlockSpecs;
    inlineContentSpecs?: AdditionalInlineContentSpecs;
    styleSpecs?: AdditionalStyleSpecs;
  }): CustomBlockNoteSchema<
    AdditionalBlockSpecs extends undefined | Record<string, never>
      ? BSchema
      : BSchema & {
          [K in keyof AdditionalBlockSpecs]: K extends string
            ? AdditionalBlockSpecs[K]["config"]
            : never;
        },
    AdditionalInlineContentSpecs extends undefined | Record<string, never>
      ? ISchema
      : ISchema & {
          [
            K in keyof AdditionalInlineContentSpecs
          ]: AdditionalInlineContentSpecs[K]["config"];
        },
    AdditionalStyleSpecs extends undefined | Record<string, never>
      ? SSchema
      : SSchema & {
          [K in keyof AdditionalStyleSpecs]: AdditionalStyleSpecs[K]["config"];
        }
  > {
    this.update({
      blockSpecs: { ...this.opts.blockSpecs, ...opts.blockSpecs },
      inlineContentSpecs: {
        ...this.opts.inlineContentSpecs,
        ...opts.inlineContentSpecs,
      },
      styleSpecs: { ...this.opts.styleSpecs, ...opts.styleSpecs },
    });

    return this as any;
  }
}
