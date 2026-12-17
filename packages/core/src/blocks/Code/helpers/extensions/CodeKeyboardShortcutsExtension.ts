import { Extension } from "@tiptap/core";
import { GapCursor } from "@tiptap/pm/gapcursor";
import { Plugin, type Selection } from "prosemirror-state";
import { findTable } from "prosemirror-tables";
import { type EditorView } from "prosemirror-view";

import { createExtension } from "../../../../editor/BlockNoteExtension.js";
import { CodeBlockOptions, getLanguageId } from "../../CodeBlockOptions.js";

export const CodeKeyboardShortcutsExtension =
  (options: CodeBlockOptions) => (key: string, blockType: string) => {
    // At a gap getTextCursorPosition() returns the adjacent block,
    // even though its shortcuts shouldn't handle the key.
    function isCodeSelection(selection: Selection, currentType: string) {
      return currentType === blockType && !(selection instanceof GapCursor);
    }

    function moveGapBeforeCode(view: EditorView, event?: InputEvent) {
      const { selection } = view.state;
      if (
        view.editable &&
        selection instanceof GapCursor &&
        selection.$from.parent.type.name === "blockContainer" &&
        selection.$from.nodeAfter?.type.name === blockType
      ) {
        // The gap is inside the blockContainer. Typing there would
        // give the new paragraph the code block's ID.
        const { tr } = view.state;
        const $before = tr.doc.resolve(selection.$from.before());
        view.dispatch(tr.setSelection(new GapCursor($before)));
        // With no keypress, WebKit can still insert at the old DOM position.
        // Keep input rules and suggestions in the normal text input path.
        if (
          event?.inputType === "insertText" &&
          event.cancelable &&
          !event.isComposing &&
          event.data
        ) {
          const text = event.data;
          event.preventDefault();
          const { from, to } = view.state.selection;
          const insert = () => view.state.tr.insertText(text).scrollIntoView();
          if (
            !view.someProp("handleTextInput", (handle) =>
              handle(view, from, to, text, insert),
            )
          ) {
            view.dispatch(insert());
          }
          return true;
        }
      }
      return false;
    }

    return createExtension({
      key,
      // Enter inserts a newline inside code. Let the arrow keys reach the
      // gap before the block even when there's no paragraph above it.
      tiptapExtensions: [
        Extension.create({
          name: "codeBlockGapCursor",
          extendNodeSchema(extension) {
            return extension.name === blockType
              ? { createGapCursor: true }
              : {};
          },
        }),
      ],
      prosemirrorPlugins: [
        new Plugin({
          props: {
            handleKeyPress: (view) => moveGapBeforeCode(view),
            handleDOMEvents: {
              // Text input can arrive without a keypress.
              beforeinput: (view, event) =>
                event.inputType.startsWith("insert") &&
                moveGapBeforeCode(view, event),
            },
          },
        }),
      ],
      keyboardShortcuts: {
        "Mod-Alt-c": ({ editor }) => {
          const cursorPosition = editor.getTextCursorPosition();

          if (
            editor.schema.blockSchema[cursorPosition.block.type].content !==
            "inline"
          ) {
            return false;
          }

          editor.updateBlock(cursorPosition.block, {
            type: blockType,
            props: {},
          });
          return true;
        },
        Delete: ({ editor }) => {
          return editor.transact((tr) => {
            const { block } = editor.getTextCursorPosition();
            if (!isCodeSelection(tr.selection, block.type)) {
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
            const { $anchor, $head } = tr.selection;
            // Code indentation targets the anchor block, while grid navigation
            // follows the head. Defer if either endpoint is in a block table.
            if (
              findTable($anchor)?.node.type.name === "blockTable" ||
              findTable($head)?.node.type.name === "blockTable"
            ) {
              return false;
            }
            const { block } = editor.getTextCursorPosition();
            if (isCodeSelection(tr.selection, block.type)) {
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
            if (!isCodeSelection(tr.selection, block.type)) {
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
          return editor.transact((tr) => {
            const { block } = editor.getTextCursorPosition();
            if (!isCodeSelection(tr.selection, block.type)) {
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
    });
  };
