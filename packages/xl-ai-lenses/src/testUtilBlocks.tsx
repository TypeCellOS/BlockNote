import {
  BlockNoteSchema,
  createBlockSpec,
  defaultProps,
  type PartialBlock,
} from "@blocknote/core";
import { createReactBlockSpec, useBlockNoteEditor } from "@blocknote/react";

// Custom blocks for the tests, with the shape of the alert block of the docs
// (`examples/06-custom-schema/01-alert-block`): a `<div>` with an icon and a
// `<div>` with the text.

const alertConfig = {
  type: "alert",
  propSchema: {
    textAlignment: defaultProps.textAlignment,
    textColor: defaultProps.textColor,
    type: {
      default: "warning",
      values: ["warning", "error", "info", "success"],
    },
  },
  content: "inline",
} as const;

/** A schema with an alert block without React. */
export const alertSchema = BlockNoteSchema.create().extend({
  blockSpecs: {
    alert: createBlockSpec(alertConfig, {
      render: (block) => {
        const alert = document.createElement("div");
        alert.className = "alert";
        alert.dataset.alertType = block.props.type;
        const icon = document.createElement("div");
        icon.contentEditable = "false";
        const text = document.createElement("div");
        alert.append(icon, text);
        return { dom: alert, contentDOM: text };
      },
    })(),
  },
});

/**
 * A schema with a React alert block whose render needs a React context, as
 * the alert of the docs needs the context of Mantine. Only a mounted editor
 * gives the context: in an editor without a view, the render throws.
 */
export const contextAlertSchema = BlockNoteSchema.create().extend({
  blockSpecs: {
    alert: createReactBlockSpec(alertConfig, {
      render: function ContextAlert(props) {
        // The hook needs the context of `BlockNoteView`, as the menu of the
        // alert of the docs needs the context of Mantine.
        useBlockNoteEditor();
        return (
          <div className="alert" data-alert-type={props.block.props.type}>
            <div contentEditable={false} />
            <div ref={props.contentRef} />
          </div>
        );
      },
    })(),
  },
});

/** A paragraph, an alert and a paragraph, with fixed IDs. */
export const alertDocument: PartialBlock<
  typeof alertSchema.blockSchema,
  typeof alertSchema.inlineContentSchema,
  typeof alertSchema.styleSchema
>[] = [
  { id: "p1", type: "paragraph", content: "First paragraph." },
  {
    id: "alert",
    type: "alert",
    props: { type: "error" },
    content: "Alert text.",
  },
  { id: "p2", type: "paragraph", content: "Second paragraph." },
];
