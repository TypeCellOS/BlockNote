import { FormattingToolbarExtension } from "@blocknote/core/extensions";
import type { CommentsExtension } from "@blocknote/core/comments";
import { RiChat3Line } from "react-icons/ri";

import { useComponentsContext } from "../../../editor/ComponentsContext.js";
import { useBlockNoteEditor } from "../../../hooks/useBlockNoteEditor.js";
import { useEditorState } from "../../../hooks/useEditorState.js";
import { useExtension } from "../../../hooks/useExtension.js";
import { useDictionary } from "../../../i18n/dictionary.js";

export function AddCommentButton() {
  const editor = useBlockNoteEditor();
  const comments = editor.getExtension<typeof CommentsExtension>("comments");

  if (!comments) {
    return null;
  }

  return (
    <AddCommentButtonInner onStart={() => comments.startPendingComment()} />
  );
}

function AddCommentButtonInner({ onStart }: { onStart: () => void }) {
  const dict = useDictionary();
  const Components = useComponentsContext()!;

  const { store } = useExtension(FormattingToolbarExtension);

  // Only shown while content is selected, as comments can't be added to an
  // empty selection.
  const selectionEmpty = useEditorState({
    selector: ({ editor }) => editor.prosemirrorState.selection.empty,
  });

  function onClick() {
    onStart();
    store.setState(false);
  }

  if (selectionEmpty) {
    return null;
  }

  return (
    <Components.FormattingToolbar.Button
      className={"bn-toolbar-button"}
      label={dict.formatting_toolbar.comment.tooltip}
      mainTooltip={dict.formatting_toolbar.comment.tooltip}
      icon={<RiChat3Line />}
      onClick={onClick}
    />
  );
}
