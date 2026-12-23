import { Mark } from "@tiptap/core";
import { BlockNoteEditor } from "../../editor/BlockNoteEditor.js";
import type {
  Extension,
  ExtensionFactoryInstance,
} from "../../editor/BlockNoteExtension.js";

export type StylePropSchema = "boolean" | "string"; // TODO: use PropSchema as name? Use objects as type similar to blocks?

// StyleConfig contains the "schema" info about a Style type
// i.e. what props it supports, what content it supports, etc.
export type StyleConfig = {
  type: string;
  readonly propSchema: StylePropSchema;
};

// StyleImplementation contains the "implementation" info for a style.
// Currently, the implementation is always a TipTap Mark.
export type StyleImplementation<T extends StyleConfig> = {
  /**
   * Names of other BlockNote text styles that cannot be active on the same text.
   * Applying this style replaces any listed style. Applying a listed style while
   * this style is active has no effect unless the listed style also excludes
   * this one. This applies both to selected text and to styles set for typing.
   *
   * Names outside the editor's style schema are ignored. A style still excludes
   * itself. Omit this option to keep the style's existing exclusion behavior.
   */
  readonly excludes?: readonly string[];
  mark: Mark;
  render: (
    value: T["propSchema"] extends "boolean" ? undefined : string,
    editor: BlockNoteEditor<any, any, any>,
  ) => {
    dom: HTMLElement;
    contentDOM?: HTMLElement;
  };
  toExternalHTML?: (
    value: T["propSchema"] extends "boolean" ? undefined : string,
    editor: BlockNoteEditor<any, any, any>,
  ) => {
    dom: HTMLElement;
    contentDOM?: HTMLElement;
  };
  runsBefore?: string[];
};

// Container for both the config and implementation of a Style,
// and the type of `implementation` is based on that of the config
export type StyleSpec<T extends StyleConfig> = {
  config: T;
  implementation: StyleImplementation<T>;
  extensions?: (Extension | ExtensionFactoryInstance)[];
};

// A Schema contains all the types (Configs) supported in an editor
// The keys are the "type" of Styles supported
export type StyleSchema = Record<string, StyleConfig>;

export type StyleSpecs = Record<string, StyleSpec<StyleConfig>>;

export type StyleSchemaFromSpecs<T extends StyleSpecs> = {
  [K in keyof T]: T[K]["config"];
};

export type Styles<T extends StyleSchema> = {
  [K in keyof T]?: T[K]["propSchema"] extends "boolean"
    ? boolean
    : T[K]["propSchema"] extends "string"
      ? string
      : never;
};
