import { NodeSelection, Plugin, PluginKey } from "prosemirror-state";
import { Decoration, DecorationSet } from "prosemirror-view";
import { isTableCellSelection } from "../../blocks/defaultBlockTypeGuards.js";
import {
  createExtension,
  createStore,
} from "../../editor/BlockNoteExtension.js";

const PLUGIN_KEY = new PluginKey(`blocknote-show-selection`);

export type EditorFocusState = "none" | "body" | "ui";

/**
 * Plugin that tracks editor vs. editor-UI focus so selections remain highlighted
 * in grey while an editor UI element has focus, and hidden when focus leaves
 * the editor completely.
 */
export const ShowSelectionExtension = createExtension(({ editor }) => {
  const store = createStore<{ editorFocus: EditorFocusState }>(
    { editorFocus: "none" },
    {
      onUpdate() {
        editor.transact((tr) => tr.setMeta(PLUGIN_KEY, {}));
      },
    },
  );

  function setEditorFocus(editorFocus: EditorFocusState) {
    if (store.state.editorFocus !== editorFocus) {
      store.setState({ editorFocus });
    }
  }

  return {
    key: "showSelection",
    store,
    mount() {
      setEditorFocus(
        editor.isFocused()
          ? "body"
          : editor.isFocused({ includeEditorUI: true })
            ? "ui"
            : "none",
      );

      const unsubBody = editor.onFocusChange(
        (_editor, { focused }) => {
          if (focused) {
            setEditorFocus("body");
          } else if (store.state.editorFocus === "body") {
            // Defer to onFocusChangeWithinUI to transition to "none" once focus
            // settles, since UI focus transitions keep includeEditorUI true and
            // do not re-emit onFocusChangeWithinUI.
            setEditorFocus("ui");
          }
        },
        { includeEditorUI: false },
      );

      const unsubUI = editor.onFocusChange(
        (_editor, { focused }) => {
          if (!focused) {
            setEditorFocus("none");
          } else if (store.state.editorFocus === "none") {
            setEditorFocus(editor.isFocused() ? "body" : "ui");
          }
        },
        { includeEditorUI: true },
      );

      return () => {
        unsubBody();
        unsubUI();
      };
    },
    prosemirrorPlugins: [
      new Plugin({
        key: PLUGIN_KEY,
        props: {
          attributes: (): Record<string, string> => {
            if (store.state.editorFocus === "ui") {
              return { "data-ui-focused": "true" };
            }
            return {};
          },
          decorations: (state) => {
            const { doc, selection } = state;
            if (
              store.state.editorFocus !== "ui" ||
              selection.empty ||
              selection instanceof NodeSelection ||
              isTableCellSelection(selection)
            ) {
              return DecorationSet.empty;
            }
            const dec = Decoration.inline(selection.from, selection.to, {
              "data-show-selection": "true",
            });
            return DecorationSet.create(doc, [dec]);
          },
        },
      }),
    ],
    /**
     * @deprecated Selection visibility is now managed automatically from editor focus state.
     */
    showSelection(_shouldShow: boolean, _key: string) {},
  } as const;
});
