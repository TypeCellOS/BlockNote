import {
  blockHasType,
  BlockSchema,
  InlineContentSchema,
  StyleSchema,
} from "@blocknote/core";
import { RiDownload2Fill } from "react-icons/ri";

import { useComponentsContext } from "../../../editor/ComponentsContext.js";
import { useBlockNoteEditor } from "../../../hooks/useBlockNoteEditor.js";
import { useEditorState } from "../../../hooks/useEditorState.js";
import { useDictionary } from "../../../i18n/dictionary.js";
import { sanitizeUrl } from "../../../util/sanitizeUrl.js";

export function FileDownloadButton({
  file,
}: {
  file?: { type: string; downloadUrl: string | undefined };
} = {}) {
  const dict = useDictionary();
  const Components = useComponentsContext()!;

  const editor = useBlockNoteEditor<
    BlockSchema,
    InlineContentSchema,
    StyleSchema
  >();

  const target = useEditorState({
    editor,
    selector: ({ editor }) => {
      if (file) {
        return { type: file.type, url: file.downloadUrl };
      }
      const selectedBlocks = editor.getSelection()?.blocks || [
        editor.getTextCursorPosition().block,
      ];

      if (selectedBlocks.length !== 1) {
        return undefined;
      }

      const block = selectedBlocks[0];

      if (
        !blockHasType(block, editor, block.type, {
          url: "string",
        })
      ) {
        return undefined;
      }

      return { type: block.type, url: block.props.url };
    },
  });

  if (!target) {
    return null;
  }

  function openUrl(url: string) {
    window.open(sanitizeUrl(url, window.location.href));
  }

  const tooltips = dict.formatting_toolbar.file_download.tooltip;
  const label = tooltips[target.type] || tooltips.file;
  const { url } = target;
  return (
    <Components.FormattingToolbar.Button
      className="bn-toolbar-button"
      label={label}
      mainTooltip={label}
      icon={<RiDownload2Fill />}
      isDisabled={!url}
      onClick={() => {
        if (!url) {
          return;
        }
        if (!file) {
          editor.focus();
          if (editor.resolveFileUrl) {
            void editor.resolveFileUrl(url).then(openUrl);
            return;
          }
        }
        openUrl(url);
      }}
    />
  );
}
