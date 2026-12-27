import { findParentNode } from "@tiptap/core";
import { EditorState, Plugin, PluginKey, Transaction } from "prosemirror-state";
import { Decoration, DecorationSet, EditorView } from "prosemirror-view";

import { trackPosition } from "../../api/positionMapping.js";
import { BlockNoteEditor } from "../../editor/BlockNoteEditor.js";
import {
  createExtension,
  createStore,
} from "../../editor/BlockNoteExtension.js";
import { UiElementPosition } from "../../extensions-shared/UiElementPosition.js";

const findBlock = findParentNode((node) => node.type.name === "blockContainer");

export type SuggestionMenuState = UiElementPosition & {
  query: string;
  ignoreQueryLength?: boolean;
};

class SuggestionMenuView {
  public state?: SuggestionMenuState;
  public emitUpdate: (triggerCharacter: string) => void;
  private rootEl?: Document | ShadowRoot;
  pluginState: SuggestionPluginState;

  constructor(
    private readonly editor: BlockNoteEditor<any, any, any>,
    emitUpdate: (menuName: string, state: SuggestionMenuState) => void,
    view: EditorView,
  ) {
    this.pluginState = undefined;

    this.emitUpdate = (menuName: string) => {
      if (!this.state) {
        throw new Error("Attempting to update uninitialized suggestions menu");
      }

      emitUpdate(menuName, {
        ...this.state,
        ignoreQueryLength: this.pluginState?.ignoreQueryLength,
      });
    };

    this.rootEl = view.root;

    // Setting capture=true ensures that any parent container of the editor that
    // gets scrolled will trigger the scroll event. Scroll events do not bubble
    // and so won't propagate to the document by default.
    this.rootEl?.addEventListener("scroll", this.handleScroll, true);
  }

  handleScroll = (event: Event) => {
    if (this.state?.show) {
      const decorationNode = this.rootEl?.querySelector(
        `[data-decoration-id="${this.pluginState!.decorationId}"]`,
      );
      if (!decorationNode) {
        return;
      }
      // Only a scroll of an ancestor of the cursor can move the menu's
      // reference. Check for contains() so this also works across realms.
      const target = event.target;
      if (
        target &&
        "contains" in target &&
        typeof target.contains === "function" &&
        !target.contains(decorationNode)
      ) {
        return;
      }
      this.state.referencePos = decorationNode
        .getBoundingClientRect()
        .toJSON() as DOMRect;
      this.emitUpdate(this.pluginState!.triggerCharacter!);
    }
  };

  update(view: EditorView, prevState: EditorState) {
    const prev: SuggestionPluginState =
      suggestionMenuPluginKey.getState(prevState);
    const next: SuggestionPluginState = suggestionMenuPluginKey.getState(
      view.state,
    );

    // See how the state changed
    const started = prev === undefined && next !== undefined;
    const stopped = prev !== undefined && next === undefined;
    const changed = prev !== undefined && next !== undefined;

    // Cancel when suggestion isn't active
    if (!started && !changed && !stopped) {
      return;
    }

    this.pluginState = stopped ? prev : next;

    if (stopped || !this.editor.isEditable) {
      // If the menu was never actually shown (`state` is still undefined - e.g.
      // it was opened while the editor was not editable, which happens when the
      // editable prop is toggled right before the menu opens), there is nothing
      // to hide, and calling `emitUpdate` here would throw "Attempting to update
      // uninitialized suggestions menu" (#2701).
      if (this.state) {
        this.state.show = false;
        this.emitUpdate(this.pluginState!.triggerCharacter);
      }

      return;
    }

    const decorationNode = this.rootEl?.querySelector(
      `[data-decoration-id="${this.pluginState!.decorationId}"]`,
    );

    if (this.editor.isEditable && decorationNode) {
      this.state = {
        show: true,
        referencePos: decorationNode
          .getBoundingClientRect()
          .toJSON() as DOMRect,
        query: this.pluginState!.query,
      };

      this.emitUpdate(this.pluginState!.triggerCharacter!);
    } else if (
      view.composing &&
      this.state?.show &&
      next &&
      prev?.decorationId === next.decorationId &&
      next.query !== this.state.query
    ) {
      // The IME replaced the decorated node. Keep filtering at the last position.
      this.state.query = next.query;
      this.emitUpdate(next.triggerCharacter);
    }
  }

  destroy() {
    this.rootEl?.removeEventListener("scroll", this.handleScroll, true);
  }

  closeMenu = () => {
    this.editor.transact((tr) => tr.setMeta(suggestionMenuPluginKey, null));
  };

  clearQuery = () => {
    if (this.pluginState === undefined) {
      return;
    }

    const queryStart = this.pluginState.queryStartPos();
    const selection = this.editor.transact((tr) => tr.selection);
    const composing = this.editor.prosemirrorView.composing;
    if (
      composing &&
      (!selection.$from.sameParent(selection.$to) ||
        selection.to !== queryStart + this.pluginState.query.length)
    ) {
      return;
    }

    this.editor._tiptapEditor
      .chain()
      .focus()
      // TODO need to make an API for this
      .deleteRange({
        from:
          queryStart -
          (this.pluginState.deleteTriggerCharacter
            ? this.pluginState.triggerCharacter!.length
            : 0),
        to: composing ? selection.to : selection.from,
      })
      .run();
  };
}

type SuggestionPluginState =
  | {
      triggerCharacter: string;
      deleteTriggerCharacter: boolean;
      queryStartPos: () => number;
      query: string;
      decorationId: string;
      awaitingTrigger?: boolean;
      compositionEnd?: number;
      ignoreQueryLength?: boolean;
    }
  | undefined;

export type SuggestionMenuOptions = {
  /**
   * The string that opens the suggestion menu when typed. Usually a single
   * character (e.g. `"/"` or `"@"`), but multi-character strings such as
   * `"img:"` are also supported. When multiple triggers could match the typed
   * text, the longest one takes precedence.
   */
  triggerCharacter: string;
  /**
   * Optional callback to determine whether the suggestion menu should be
   * opened in the current editor state. Return `false` to prevent the
   * menu from opening (e.g. when the cursor is inside table content).
   */
  shouldOpen?: (tr: Transaction) => boolean;
};

const suggestionMenuPluginKey = new PluginKey<SuggestionPluginState>(
  "SuggestionMenuPlugin",
);

/**
 * A ProseMirror plugin for suggestions, designed to make '/'-commands possible as well as mentions.
 *
 * This is basically a simplified version of TipTap's [Suggestions](https://github.com/ueberdosis/tiptap/tree/db92a9b313c5993b723c85cd30256f1d4a0b65e1/packages/suggestion) plugin.
 *
 * This version is adapted from the aforementioned version in the following ways:
 * - This version supports generic items instead of only strings (to allow for more advanced filtering for example)
 * - This version hides some unnecessary complexity from the user of the plugin.
 * - This version handles key events differently
 */
export const SuggestionMenu = createExtension(({ editor }) => {
  const suggestionMenus = new Map<string, SuggestionMenuOptions>();
  let composing = false;
  let view: SuggestionMenuView | undefined = undefined;
  const store = createStore<
    (SuggestionMenuState & { triggerCharacter: string }) | undefined
  >(undefined);
  return {
    key: "suggestionMenu",
    store,
    addSuggestionMenu: (options: SuggestionMenuOptions) => {
      suggestionMenus.set(options.triggerCharacter, options);
    },
    removeSuggestionMenu: (triggerCharacter: string) => {
      suggestionMenus.delete(triggerCharacter);
    },
    closeMenu: () => {
      view?.closeMenu();
    },
    clearQuery: () => {
      view?.clearQuery();
    },
    shown: () => {
      return view?.state?.show || false;
    },
    openSuggestionMenu: (
      triggerCharacter: string,
      pluginState?: {
        deleteTriggerCharacter?: boolean;
        ignoreQueryLength?: boolean;
      },
    ) => {
      if (editor.headless) {
        return;
      }

      editor.focus();

      editor.transact((tr) => {
        if (pluginState?.deleteTriggerCharacter) {
          tr.insertText(triggerCharacter);
        }
        tr.scrollIntoView().setMeta(suggestionMenuPluginKey, {
          triggerCharacter: triggerCharacter,
          deleteTriggerCharacter: pluginState?.deleteTriggerCharacter || false,
          ignoreQueryLength: pluginState?.ignoreQueryLength || false,
        });
      });
    },
    // TODO this whole plugin needs to be refactored (but I've done the minimal)
    prosemirrorPlugins: [
      new Plugin({
        key: suggestionMenuPluginKey,

        view: (v) => {
          composing = false;
          view = new SuggestionMenuView(
            editor,
            (triggerCharacter, state) => {
              store.setState({ ...state, triggerCharacter });
            },
            v,
          );
          return view;
        },

        state: {
          // Initialize the plugin's internal state.
          init(): SuggestionPluginState {
            return undefined;
          },

          // Apply changes to the plugin state from an editor transaction.
          apply: (
            transaction,
            prev,
            oldState,
            newState,
          ): SuggestionPluginState => {
            // Ignore transactions in code blocks.
            if (transaction.selection.$from.parent.type.spec.code) {
              return prev;
            }

            // Either contains the trigger character if the menu should be shown,
            // or null if it should be hidden.
            const suggestionPluginTransactionMeta: {
              triggerCharacter: string;
              deleteTriggerCharacter?: boolean;
              ignoreQueryLength?: boolean;
            } | null = transaction.getMeta(suggestionMenuPluginKey);

            if (
              typeof suggestionPluginTransactionMeta === "object" &&
              suggestionPluginTransactionMeta !== null
            ) {
              if (prev) {
                // Close the previous menu if it exists
                view?.closeMenu();
              }
              const trackedPosition = trackPosition(
                editor,
                // Some keyboards keep composed text selected, so use its end.
                newState.selection.to -
                  // Need to account for the trigger char that was inserted, so we offset the position by the length of the trigger character.
                  suggestionPluginTransactionMeta.triggerCharacter.length,
              );
              return {
                triggerCharacter:
                  suggestionPluginTransactionMeta.triggerCharacter,
                deleteTriggerCharacter:
                  suggestionPluginTransactionMeta.deleteTriggerCharacter !==
                  false,
                // When reading the queryStartPos, we offset the result by the length of the trigger character, to make it easy on the caller
                queryStartPos: () =>
                  trackedPosition() +
                  suggestionPluginTransactionMeta.triggerCharacter.length,
                query: "",
                decorationId: `id_${Math.floor(Math.random() * 0xffffffff)}`,
                ignoreQueryLength:
                  suggestionPluginTransactionMeta?.ignoreQueryLength,
              };
            }

            // Checks if the menu is hidden, in which case it doesn't need to be hidden or updated.
            if (prev === undefined) {
              return prev;
            }

            const { selection, doc } = newState;
            const inComposition =
              composing || transaction.getMeta("composition") !== undefined;
            // A marked segment can move within the text inserted by the IME.
            const compositionEnd = inComposition
              ? transaction.mapping.map(
                  prev.compositionEnd ?? oldState.selection.to,
                )
              : undefined;

            if (
              (!selection.empty &&
                (!inComposition ||
                  !selection.$from.sameParent(selection.$to))) ||
              (compositionEnd !== undefined && selection.to > compositionEnd) ||
              suggestionPluginTransactionMeta === null ||
              transaction.getMeta("focus") ||
              transaction.getMeta("blur") ||
              transaction.getMeta("pointer")
            ) {
              return undefined;
            }

            const queryStart = prev.queryStartPos();
            const triggerStart =
              queryStart -
              (prev.deleteTriggerCharacter ? prev.triggerCharacter.length : 0);
            if (selection.to < queryStart) {
              // iOS can remove and reinsert the trigger during a single commit.
              if (
                composing &&
                (transaction.docChanged || prev.awaitingTrigger) &&
                selection.empty &&
                selection.to === triggerStart
              ) {
                return { ...prev, compositionEnd, awaitingTrigger: true };
              }
              return undefined;
            }

            if (
              !selection.$from.sameParent(doc.resolve(queryStart)) ||
              selection.from < triggerStart ||
              (prev.deleteTriggerCharacter &&
                (inComposition || prev.awaitingTrigger) &&
                doc.textBetween(triggerStart, queryStart) !==
                  prev.triggerCharacter)
            ) {
              return undefined;
            }

            // The IME may keep the query selected until it is confirmed.
            return {
              ...prev,
              compositionEnd,
              awaitingTrigger: false,
              query: doc.textBetween(queryStart, selection.to),
            };
          },
        },

        props: {
          handleDOMEvents: {
            compositionstart() {
              // ProseMirror flushes the new selection before view.composing is true.
              composing = true;
            },
            blur() {
              composing = false;
            },
            compositionend(pmView) {
              composing = false;
              const pending = suggestionMenuPluginKey.getState(pmView.state);
              if (!pending?.awaitingTrigger) {
                return;
              }

              // Let ProseMirror process the final insertion before dismissing.
              const win = pmView.dom.ownerDocument.defaultView;
              win?.requestAnimationFrame(() => {
                if (
                  !pmView.isDestroyed &&
                  !pmView.composing &&
                  suggestionMenuPluginKey.getState(pmView.state) === pending
                ) {
                  view?.closeMenu();
                }
              });
            },
          },

          handleTextInput(view, from, _to, text, deflt) {
            const doc = view.state.doc;
            // Sort triggers by length (longest first) so that a more specific
            // multi-character trigger (e.g. "img:") is preferred over a shorter
            // one (e.g. ":") that would otherwise shadow it by matching first.
            const triggers = [...suggestionMenus.entries()].sort(
              ([a], [b]) => b.length - a.length,
            );
            for (const [trigger, menuOptions] of triggers) {
              const input =
                doc.textBetween(
                  // If the cursor is at the very start of the document, and we are checking if
                  // an n-character trigger has been entered (e.g. "img:"), we need to get the n
                  // characters before the text cursor to compare do so. However, the text cursor
                  // may be near the start of the document and not have n characters before it.
                  Math.max(0, from - (trigger.length - text.length)),
                  from,
                ) + text;
              if (trigger === input) {
                // Check the per-suggestion-menu filter before activating.
                if (
                  menuOptions.shouldOpen &&
                  !menuOptions.shouldOpen(view.state.tr)
                ) {
                  continue;
                }
                // Inserting the text ourselves would interrupt a composition.
                view.dispatch(deflt());
                view.dispatch(
                  view.state.tr
                    .setMeta(suggestionMenuPluginKey, {
                      triggerCharacter: input,
                    })
                    .scrollIntoView(),
                );
                return true;
              }
            }
            return false;
          },

          // Setup decorator on the currently active suggestion.
          decorations(state) {
            const suggestionPluginState: SuggestionPluginState = (
              this as Plugin
            ).getState(state);

            if (
              suggestionPluginState === undefined ||
              suggestionPluginState.awaitingTrigger
            ) {
              return null;
            }

            // If the menu was opened programmatically by another extension, it may not use a trigger character. In this
            // case, the decoration is set on the whole block instead, as the decoration range would otherwise be empty.
            // It has no `nodeName`, which would wrap the block in an extra element and so take it out of any layout set
            // on its parent's direct children.
            if (!suggestionPluginState.deleteTriggerCharacter) {
              const blockNode = findBlock(state.selection);
              if (blockNode) {
                return DecorationSet.create(state.doc, [
                  Decoration.node(
                    blockNode.pos,
                    blockNode.pos + blockNode.node.nodeSize,
                    {
                      class: "bn-suggestion-decorator",
                      "data-decoration-id": suggestionPluginState.decorationId,
                    },
                  ),
                ]);
              }
            }
            // Creates an inline decoration around the trigger character.
            return DecorationSet.create(state.doc, [
              Decoration.inline(
                suggestionPluginState.queryStartPos() -
                  suggestionPluginState.triggerCharacter!.length,
                suggestionPluginState.queryStartPos(),
                {
                  nodeName: "span",
                  class: "bn-suggestion-decorator",
                  "data-decoration-id": suggestionPluginState.decorationId,
                },
              ),
            ]);
          },
        },
      }),
    ],
  } as const;
});
