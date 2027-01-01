import {
  blockHasType,
  BlockSchema,
  defaultProps,
  DefaultProps,
  editorHasBlockWithType,
  InlineContentSchema,
  StyleSchema,
} from "@blocknote/core";
import { TableBehaviorExtension } from "@blocknote/core/extensions";
import { CellSelection } from "@tiptap/pm/tables";
import type { IconType } from "../../../icons.js";
import {
  RiAlignCenter,
  RiAlignJustify,
  RiAlignLeft,
  RiAlignRight,
} from "react-icons/ri";

import { useComponentsContext } from "../../../editor/ComponentsContext.js";
import { useBlockNoteEditor } from "../../../hooks/useBlockNoteEditor.js";
import { useEditorDirection } from "../../../hooks/useEditorDirection.js";
import { useEditorEditability } from "../../../hooks/useEditorEditability.js";
import { useEditorState } from "../../../hooks/useEditorState.js";
import { useDictionary } from "../../../i18n/dictionary.js";

type TextAlignment = DefaultProps["textAlignment"];

const icons: Record<TextAlignment, IconType> = {
  left: RiAlignLeft,
  center: RiAlignCenter,
  right: RiAlignRight,
  justify: RiAlignJustify,
};

export function TextAlignButton({
  textAlignment,
}: {
  textAlignment: TextAlignment;
}) {
  const Components = useComponentsContext()!;
  const dict = useDictionary();
  const direction = useEditorDirection();

  const editor = useBlockNoteEditor<
    BlockSchema,
    InlineContentSchema,
    StyleSchema
  >();
  const isEditable = useEditorEditability(editor);
  const tableBehavior = editor.getExtension(TableBehaviorExtension);

  const state = useEditorState({
    editor,
    selector: ({ editor }) => {
      const isSelected = tableBehavior?.isCellSelectionAligned(textAlignment);
      if (isSelected !== undefined) {
        return { type: "cells" as const, isSelected };
      }
      if (editor.transact((tr) => tr.selection instanceof CellSelection)) {
        return;
      }

      const selectedBlocks = editor.getSelection()?.blocks || [
        editor.getTextCursorPosition().block,
      ];

      const alignments = selectedBlocks.flatMap((block) => {
        if (
          blockHasType(block, editor, block.type, {
            textAlignment: defaultProps.textAlignment,
          })
        ) {
          return [block.props.textAlignment];
        }
        return [];
      });
      return alignments.length
        ? {
            type: "blocks" as const,
            blocks: selectedBlocks,
            isSelected: alignments.every(
              (alignment) => alignment === textAlignment,
            ),
          }
        : undefined;
    },
  });

  if (state === undefined || !isEditable) {
    return null;
  }

  function setTextAlignment(target: NonNullable<typeof state>) {
    if (!editor.isEditable) {
      return;
    }
    editor.focus();
    if (target.type === "cells") {
      tableBehavior?.setCellSelectionTextAlignment(textAlignment);
      return;
    }

    for (const block of target.blocks) {
      if (
        blockHasType(block, editor, block.type, {
          textAlignment: defaultProps.textAlignment,
        }) &&
        editorHasBlockWithType(editor, block.type, {
          textAlignment: defaultProps.textAlignment,
        })
      ) {
        editor.updateBlock(block, { props: { textAlignment } });
      } else if (blockHasType(block, editor, "table")) {
        tableBehavior?.setCellSelectionTextAlignment(textAlignment);
      }
    }
  }

  const Icon: IconType = icons[textAlignment];
  const labelAlignment =
    direction === "rtl" && textAlignment === "left"
      ? "right"
      : direction === "rtl" && textAlignment === "right"
        ? "left"
        : textAlignment;
  const tooltip = dict.formatting_toolbar[`align_${labelAlignment}`].tooltip;
  return (
    <Components.FormattingToolbar.Button
      className={"bn-toolbar-button bn-text-align-button"}
      data-test={`alignText${
        textAlignment.slice(0, 1).toUpperCase() + textAlignment.slice(1)
      }`}
      onClick={() => setTextAlignment(state)}
      isSelected={state.isSelected}
      label={tooltip}
      mainTooltip={tooltip}
      icon={<Icon />}
    />
  );
}
