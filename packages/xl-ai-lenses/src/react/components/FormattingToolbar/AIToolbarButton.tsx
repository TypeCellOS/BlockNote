import { BlockSchema, InlineContentSchema, StyleSchema } from "@blocknote/core";
import { FormattingToolbarExtension } from "@blocknote/core/extensions";
import {
  useBlockNoteEditor,
  useComponentsContext,
  useEditorState,
  useExtension,
} from "@blocknote/react";
import { RiSparkling2Fill } from "react-icons/ri";
import { AIMenuExtension } from "../../AIMenuExtension.js";
import { useAIDictionary } from "../../hooks/index.js";

export function AIToolbarButton() {
  const dict = useAIDictionary();
  const Components = useComponentsContext()!;

  const editor = useBlockNoteEditor<
    BlockSchema,
    InlineContentSchema,
    StyleSchema
  >();

  const ai = useExtension(AIMenuExtension);
  const formattingToolbar = useExtension(FormattingToolbarExtension);

  const onClick = () => {
    const selection = editor.getSelection();
    if (!selection) {
      throw new Error("No selection");
    }

    const lastBlock = selection.blocks.at(-1);
    if (!lastBlock) {
      throw new Error("No selected block");
    }
    const position = lastBlock.id;

    ai.openAIMenuAtBlock(position);
    formattingToolbar.store.setState(false);
  };

  // As the other buttons of the toolbar: it follows a change of the
  // editable state (for example the lock of a run of the agent).
  const editable = useEditorState({
    editor,
    selector: ({ editor }) => editor.isEditable,
  });
  if (!editable) {
    return null;
  }

  return (
    <Components.Generic.Toolbar.Button
      className={"bn-toolbar-button"}
      label={dict.formatting_toolbar.ai.tooltip}
      mainTooltip={dict.formatting_toolbar.ai.tooltip}
      icon={<RiSparkling2Fill />}
      onClick={onClick}
    />
  );
}
