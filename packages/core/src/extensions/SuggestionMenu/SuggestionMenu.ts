import { type EditorEvents, findParentNode, posToDOMRect } from "@tiptap/core";
import { EditorState, Plugin, PluginKey, Transaction } from "prosemirror-state";
import { Decoration, DecorationSet, EditorView } from "prosemirror-view";

import { getYSyncMeta } from "../../api/getYSyncMeta.js";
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
  queryStartPos?: () => number;
  public emitUpdate: (triggerCharacter: string) => void;
  private rootEl?: Document | ShadowRoot;
  private closedQuery?: {
    doc: Transaction["doc"];
    from: number;
    to: number;
    anchors?: {
      start: () => number;
      afterFirst: () => number;
      end: () => number;
    };
  };
  pluginState: SuggestionPluginState;

  constructor(
    private readonly editor: BlockNoteEditor<any, any, any>,
    emitUpdate: (menuName: string, state: SuggestionMenuState) => void,
    private readonly view: EditorView,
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

    this.editor._tiptapEditor.on("transaction", this.mapClosedQuery);
    this.rootEl = view.root;

    // Setting capture=true ensures that any parent container of the editor that
    // gets scrolled will trigger the scroll event. Scroll events do not bubble
    // and so won't propagate to the document by default.
    this.rootEl?.addEventListener("scroll", this.handleScroll, true);
  }

  private getReference(scroll?: Event) {
    const { view, pluginState } = this;
    if (
      view.isDestroyed ||
      !pluginState ||
      pluginState.awaitingTrigger ||
      suggestionMenuPluginKey.getState(view.state) !== pluginState
    ) {
      return;
    }

    const { decorationId, triggerStart, triggerCharacter } = pluginState;
    const decorationNode = this.rootEl?.querySelector(
      `[data-decoration-id="${decorationId}"]`,
    );
    const end = triggerStart + triggerCharacter.length;
    // The IME can own the trigger from the start, before it can be decorated.
    // Keep an open menu at its last position unless an ancestor scrolls.
    if (
      !decorationNode &&
      (!view.composing ||
        !pluginState.deleteTriggerCharacter ||
        (!scroll && this.state?.show) ||
        triggerStart < 0 ||
        end > view.state.doc.content.size ||
        view.state.doc.textBetween(triggerStart, end) !== triggerCharacter)
    ) {
      return;
    }

    // Check for contains() so this also works across realms.
    const target = scroll?.target;
    if (
      target &&
      "contains" in target &&
      typeof target.contains === "function" &&
      !target.contains(decorationNode ?? view.domAtPos(triggerStart, 1).node)
    ) {
      return;
    }

    return (
      decorationNode?.getBoundingClientRect() ??
      posToDOMRect(view, triggerStart, end)
    );
  }

  handleScroll = (event: Event) => {
    if (this.state?.show) {
      const reference = this.getReference(event);
      if (reference) {
        this.state.referencePos = reference.toJSON() as DOMRect;
        this.emitUpdate(this.pluginState!.triggerCharacter);
      }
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

    // Opening a menu can itself insert the trigger. Wait for the view update
    // to anchor the query to it, after Yjs has synced the transaction.
    if (
      !this.queryStartPos ||
      next?.decorationId !== prev?.decorationId ||
      (prev?.awaitingTrigger && !next?.awaitingTrigger)
    ) {
      // Opening without a trigger on a new document can precede the first
      // Yjs item. In that case wait until there is text to track.
      this.queryStartPos =
        !next ||
        !this.editor.getExtension("yPositionMapping") ||
        (next.triggerStart === next.queryEnd && this.editor.isEmpty)
          ? undefined
          : trackPosition(
              this.editor,
              next.triggerStart +
                (next.deleteTriggerCharacter
                  ? next.triggerCharacter.length
                  : 0),
            );
    }

    this.pluginState = stopped ? prev : next;
    // Menu items can close before clearing the query. Its coordinates
    // still refer to the document before the closing transaction.
    this.closedQuery =
      stopped && !prev.awaitingTrigger && prev.triggerStart < prev.queryEnd
        ? { doc: prevState.doc, from: prev.triggerStart, to: prev.queryEnd }
        : undefined;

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

    // iOS can delete the marked query and insert its replacement in two
    // transactions. Don't request the unfiltered list in between.
    if (
      view.composing &&
      this.state?.show &&
      this.state.query &&
      next?.deleteTriggerCharacter &&
      !next.awaitingTrigger &&
      !next.query &&
      next.decorationId === prev?.decorationId
    ) {
      view.dom.ownerDocument.defaultView?.requestAnimationFrame(() => {
        if (
          !view.isDestroyed &&
          suggestionMenuPluginKey.getState(view.state) === next &&
          this.state?.show &&
          this.state.query
        ) {
          this.state.query = "";
          this.emitUpdate(next.triggerCharacter);
        }
      });
      return;
    }

    const reference = this.getReference();
    if (reference) {
      this.state = {
        show: true,
        referencePos: reference.toJSON() as DOMRect,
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
    this.editor._tiptapEditor.off("transaction", this.mapClosedQuery);
    this.rootEl?.removeEventListener("scroll", this.handleScroll, true);
  }

  closeMenu = () => {
    this.editor.transact((tr) => tr.setMeta(suggestionMenuPluginKey, null));
  };

  private mapClosedQuery = ({
    transaction,
    appendedTransactions,
  }: EditorEvents["transaction"]) => {
    const range = this.closedQuery;
    if (!range) {
      return;
    }
    // An editor state can be applied speculatively. Only follow steps
    // that were actually dispatched, including appended transactions.
    this.closedQuery = undefined;
    for (const tr of [transaction, ...appendedTransactions]) {
      if (!tr.docChanged) {
        continue;
      }
      if (tr.before !== range.doc) {
        return;
      }

      if (getYSyncMeta(tr) || tr.getMeta("y-sync-transaction")) {
        // Sync may replace the whole document. A deletion can collapse one
        // side of the trigger, so verify both sides of its first character.
        const anchors = range.anchors;
        if (!anchors) {
          return;
        }
        try {
          range.from = anchors.start();
          if (range.from + 1 !== anchors.afterFirst()) {
            return;
          }
          range.to = anchors.end();
        } catch (error) {
          // A peer removed the block that owned the query.
          if (
            error instanceof Error &&
            error.message === "Position not found, cannot track positions"
          ) {
            return;
          }
          throw error;
        }
      } else {
        // Local steps distinguish insertions of identical text that Yjs can
        // represent as a single insertion on either side of the query.
        const from = tr.mapping.mapResult(range.from, 1);
        const to = tr.mapping.mapResult(range.to, -1);
        if (from.deleted || to.deleted) {
          return;
        }
        range.from = from.pos;
        range.to = to.pos;
        range.anchors = undefined;
      }
      range.doc = tr.doc;
    }
    // Stop tracking as soon as the cursor leaves the query.
    const { doc, selection } = this.view.state;
    if (
      range.doc !== doc ||
      range.from >= range.to ||
      (range.to !== selection.from && range.to !== selection.to)
    ) {
      return;
    }
    if (!range.anchors && this.editor.getExtension("yPositionMapping")) {
      range.anchors = {
        start: trackPosition(this.editor, range.from, "right"),
        afterFirst: trackPosition(this.editor, range.from + 1),
        end: trackPosition(this.editor, range.to),
      };
    }
    this.closedQuery = range;
  };

  private matchesQuery(from: number, to: number) {
    const closed = this.closedQuery;
    if (closed) {
      return (
        closed.doc === this.view.state.doc &&
        closed.from === from &&
        closed.to === to
      );
    }
    return (
      this.pluginState === suggestionMenuPluginKey.getState(this.view.state) &&
      to === this.pluginState?.queryEnd
    );
  }

  clearQuery = () => {
    if (this.pluginState === undefined || this.pluginState.awaitingTrigger) {
      return;
    }

    const {
      triggerStart,
      queryEnd,
      triggerCharacter,
      deleteTriggerCharacter,
      query,
    } = this.pluginState;
    const { selection, doc } = this.editor.transact((tr) => tr);
    const composing = this.editor.prosemirrorView.composing;
    const to = composing ? selection.to : selection.from;
    const from = to - (queryEnd - triggerStart);
    if (
      doc !== this.view.state.doc ||
      !selection.$from.sameParent(selection.$to) ||
      from < selection.$from.start() ||
      !this.matchesQuery(from, to) ||
      doc.textBetween(from, to) !==
        (deleteTriggerCharacter ? triggerCharacter : "") + query
    ) {
      return;
    }

    this.closedQuery = undefined;
    this.editor.transact((tr) => tr.delete(from, to).scrollIntoView());
    this.editor.focus();
  };
}

type SuggestionPluginState =
  | {
      triggerCharacter: string;
      deleteTriggerCharacter: boolean;
      triggerStart: number;
      queryEnd: number;
      query: string;
      decorationId: string;
      awaitingTrigger?: boolean;
      compositionEnd?: number;
      triggerMovedDuringComposition?: boolean;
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
              const triggerCharacter =
                suggestionPluginTransactionMeta.triggerCharacter;
              const deleteTriggerCharacter =
                suggestionPluginTransactionMeta.deleteTriggerCharacter !==
                false;
              const triggerLength = deleteTriggerCharacter
                ? triggerCharacter.length
                : 0;
              // Some keyboards keep composed text selected, so use its end.
              const queryEnd = newState.selection.to;
              const triggerStart = queryEnd - triggerLength;
              return {
                triggerCharacter,
                deleteTriggerCharacter,
                triggerStart,
                queryEnd,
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

            const triggerLength = prev.deleteTriggerCharacter
              ? prev.triggerCharacter.length
              : 0;
            // Keep new query text and a reinserted trigger after their anchor.
            const side = triggerLength > 0 && !prev.awaitingTrigger ? 1 : -1;
            // Yjs resolves relative positions during sync. The regular position
            // tracker only sees this transaction after the plugin has applied it.
            const triggerStart =
              getYSyncMeta(transaction) && view?.queryStartPos
                ? view.queryStartPos() - triggerLength
                : transaction.mapping.map(prev.triggerStart, side);
            const queryStart = triggerStart + triggerLength;
            if (selection.to < queryStart) {
              // iOS can remove and reinsert the trigger during a single commit.
              if (
                composing &&
                (transaction.docChanged || prev.awaitingTrigger) &&
                selection.empty &&
                selection.to === triggerStart
              ) {
                return {
                  ...prev,
                  triggerStart,
                  compositionEnd,
                  awaitingTrigger: true,
                };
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
              triggerMovedDuringComposition:
                inComposition && triggerStart !== prev.triggerStart,
              awaitingTrigger: false,
              triggerStart,
              queryEnd: selection.to,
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
            // Rewrapping a moving trigger can interrupt native composition
            // and turn the commit into a second insertion.
            if (suggestionPluginState.triggerMovedDuringComposition) {
              return null;
            }

            // Creates an inline decoration around the trigger character.
            return DecorationSet.create(state.doc, [
              Decoration.inline(
                suggestionPluginState.triggerStart,
                suggestionPluginState.triggerStart +
                  suggestionPluginState.triggerCharacter.length,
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
