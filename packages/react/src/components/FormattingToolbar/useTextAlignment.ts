import {
  blockHasType,
  BlockSchema,
  defaultProps,
  DefaultProps,
  editorHasBlockWithType,
  InlineContentSchema,
  mapTableCell,
  StyleSchema,
  TableContent,
} from "@blocknote/core";
import { TableHandlesExtension } from "@blocknote/core/extensions";
import { useCallback } from "react";
import type { IconType } from "../../icons.js";
import {
  RiAlignCenter,
  RiAlignJustify,
  RiAlignLeft,
  RiAlignRight,
} from "react-icons/ri";

import { useBlockNoteEditor } from "../../hooks/useBlockNoteEditor.js";
import { useEditorDirection } from "../../hooks/useEditorDirection.js";
import { useEditorState } from "../../hooks/useEditorState.js";
import { useDictionary } from "../../i18n/dictionary.js";

type TextAlignment = DefaultProps["textAlignment"];

const icons: Record<TextAlignment, IconType> = {
  left: RiAlignLeft,
  center: RiAlignCenter,
  right: RiAlignRight,
  justify: RiAlignJustify,
};

export function useTextAlignment() {
  const dict = useDictionary();
  const direction = useEditorDirection();

  const editor = useBlockNoteEditor<
    BlockSchema,
    InlineContentSchema,
    StyleSchema
  >();

  const state = useEditorState({
    editor,
    selector: ({ editor }) => {
      if (!editor.isEditable) {
        return undefined;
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
        if (
          selectedBlocks.length === 1 &&
          blockHasType(block, editor, "table")
        ) {
          const selection = editor
            .getExtension(TableHandlesExtension)
            ?.getCellSelection();
          const content = block.content as TableContent<
            InlineContentSchema,
            StyleSchema
          >;
          return (
            selection?.cells.map(
              ({ row, col }) =>
                mapTableCell(content.rows[row].cells[col]).props.textAlignment,
            ) ?? []
          );
        }
        return [];
      });
      return alignments.length
        ? { alignments, blocks: selectedBlocks }
        : undefined;
    },
  });

  const setTextAlignment = useCallback(
    (textAlignment: TextAlignment) => {
      if (state === undefined) {
        return;
      }

      editor.focus();
      for (const block of state.blocks) {
        if (
          blockHasType(block, editor, block.type, {
            textAlignment: defaultProps.textAlignment,
          }) &&
          editorHasBlockWithType(editor, block.type, {
            textAlignment: defaultProps.textAlignment,
          })
        ) {
          editor.updateBlock(block, {
            props: { textAlignment },
          });
        } else if (blockHasType(block, editor, "table")) {
          editor
            .getExtension(TableHandlesExtension)
            ?.setCellTextAlignment(textAlignment);
        }
      }
    },
    [editor, state],
  );

  if (!state) {
    return undefined;
  }

  function getOption(alignment: TextAlignment) {
    // Left and right represent start and end in the document.
    const display =
      direction === "rtl" && alignment === "left"
        ? "right"
        : direction === "rtl" && alignment === "right"
          ? "left"
          : alignment;
    return {
      Icon: icons[display],
      ...dict.formatting_toolbar[`align_${display}`],
      onClick: () => setTextAlignment(alignment),
    };
  }

  return { alignments: state.alignments, getOption };
}
