import { Plugin } from "prosemirror-state";
import type { BlockNoteEditor } from "../../../../editor/BlockNoteEditor.js";
import { createExtension } from "../../../../editor/BlockNoteExtension.js";
import {
  getBlockTypeShortcut,
  matchesBlockTypeShortcutModifiers,
} from "../../../blockTypeShortcuts.js";
import { CodeBlockOptions, getLanguageId } from "../../CodeBlockOptions.js";

function convertToCodeBlock(
  editor: BlockNoteEditor<any, any, any>,
  blockType: string,
): boolean {
  const cursorPosition = editor.getTextCursorPosition();

  if (
    editor.schema.blockSchema[cursorPosition.block.type].content !== "inline"
  ) {
    return false;
  }

  editor.updateBlock(cursorPosition.block, {
    type: blockType,
    props: {},
  });
  return true;
}

export const CodeKeyboardShortcutsExtension =
  (options: CodeBlockOptions) => (key: string, blockType: string) =>
    createExtension(({ editor }) => ({
      key,
      prosemirrorPlugins: [
        new Plugin({
          props: {
            handleKeyDown: (_view, event) => {
              // On dead-key layouts (e.g. Dutch / US-International), the
              // browser can report `event.key === "Dead"`, which makes
              // prosemirror-keymap skip its `keyCode` fallback.
              if (
                event.key === "Dead" &&
                event.code === "Backquote" &&
                matchesBlockTypeShortcutModifiers(event)
              ) {
                return convertToCodeBlock(editor, blockType);
              }
              return false;
            },
          },
        }),
      ],
      keyboardShortcuts: {
        [getBlockTypeShortcut("`")]: ({ editor }) =>
          convertToCodeBlock(editor, blockType),
        Delete: ({ editor }) => {
          return editor.transact((tr) => {
            const { block } = editor.getTextCursorPosition();
            if (block.type !== blockType) {
              return false;
            }
            const { $from } = tr.selection;

            // When inside empty codeblock, on `DELETE` key press, delete the codeblock
            if (!$from.parent.textContent) {
              editor.removeBlocks([block]);

              return true;
            }

            return false;
          });
        },
        Tab: ({ editor }) => {
          if (options.indentLineWithTab === false) {
            return false;
          }

          return editor.transact((tr) => {
            const { block } = editor.getTextCursorPosition();
            if (block.type === blockType) {
              // TODO should probably only tab when at a line start or already tabbed in
              tr.insertText("  ");
              return true;
            }

            return false;
          });
        },
        Enter: ({ editor }) => {
          return editor.transact((tr) => {
            const { block, nextBlock } = editor.getTextCursorPosition();
            if (block.type !== blockType) {
              return false;
            }
            const { $from } = tr.selection;

            const isAtEnd = $from.parentOffset === $from.parent.nodeSize - 2;
            const endsWithDoubleNewline =
              $from.parent.textContent.endsWith("\n\n");

            // The user is trying to exit the code block by pressing enter at the end of the code block
            if (isAtEnd && endsWithDoubleNewline) {
              // Remove the double newline
              tr.delete($from.pos - 2, $from.pos);

              // If there is a next block, move the cursor to it
              if (nextBlock) {
                editor.setTextCursorPosition(nextBlock, "start");
                return true;
              }

              // If there is no next block, insert a new paragraph
              const [newBlock] = editor.insertBlocks(
                [{ type: "paragraph" }],
                block,
                "after",
              );
              // Move the cursor to the new block
              editor.setTextCursorPosition(newBlock, "start");

              return true;
            }

            tr.insertText("\n");
            return true;
          });
        },
        "Shift-Enter": ({ editor }) => {
          return editor.transact(() => {
            const { block } = editor.getTextCursorPosition();
            if (block.type !== blockType) {
              return false;
            }

            const [newBlock] = editor.insertBlocks(
              // insert a new paragraph
              [{ type: "paragraph" }],
              block,
              "after",
            );
            // move the cursor to the new block
            editor.setTextCursorPosition(newBlock, "start");
            return true;
          });
        },
      },
      inputRules: [
        {
          find: /^```(.*?)\s$/,
          replace: ({ match }) => {
            const languageName = match[1].trim();
            // Without a language suffix there is nothing to resolve, so fall
            // back to the default rather than storing an empty language that
            // no highlighter can render.
            const attributes = {
              language:
                getLanguageId(options, languageName) ??
                (languageName || options.defaultLanguage || "text"),
            };

            return {
              type: blockType,
              props: {
                language: attributes.language,
              },
              content: [],
            };
          },
        },
      ],
    }))();
