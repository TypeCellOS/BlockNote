import type { Schema } from "prosemirror-model";
import { Plugin, type PluginView } from "prosemirror-state";
import { ySyncPlugin } from "y-prosemirror";
import * as Y from "yjs";
import {
  createExtension,
  createStore,
  type ExtensionOptions,
} from "../../editor/BlockNoteExtension.js";
import type { CollaborationOptions } from "./index.js";

function findUnsupportedNode(
  fragment: Y.XmlFragment,
  schema: Schema,
): string | undefined {
  const pending = [fragment];
  while (pending.length) {
    for (const child of pending.pop()!.toArray()) {
      if (!(child instanceof Y.XmlElement)) {
        continue;
      }
      if (!Object.hasOwn(schema.nodes, child.nodeName)) {
        return child.nodeName;
      }
      pending.push(child);
    }
  }
  return undefined;
}

export const YSyncExtension = createExtension(
  ({
    editor,
    options,
  }: ExtensionOptions<Pick<CollaborationOptions, "fragment">>) => {
    const { fragment } = options;
    let unsupportedNode: string | undefined;
    const store = createStore<{ unsupportedNode: string | undefined }>({
      unsupportedNode: undefined,
    });
    const sync: Plugin = ySyncPlugin(fragment);

    const guardedSync = new Plugin({
      ...sync.spec,
      filterTransaction(transaction, state) {
        return (
          (unsupportedNode === undefined || !transaction.docChanged) &&
          (sync.spec.filterTransaction?.(transaction, state) ?? true)
        );
      },
      view(view) {
        const doc = fragment.doc!;
        let disposed = false;
        let releaseEditingLock: (() => void) | undefined;
        let bindingView: PluginView | undefined;

        function stopSync(nodeName: string) {
          unsupportedNode = nodeName;
          bindingView?.destroy?.();
          bindingView = undefined;

          // Don’t dispatch or notify React in a plugin view constructor or in
          // the middle of broadcasting a remote Yjs change.
          queueMicrotask(() => {
            if (disposed) {
              return;
            }
            releaseEditingLock = editor.acquireEditingLock();
            store.setState({ unsupportedNode: nodeName });
          });
        }

        function beforeObservers(transaction: Y.Transaction) {
          if (unsupportedNode !== undefined) {
            return;
          }

          // Text and attribute edits cannot introduce nodes. Only inspect
          // changed child lists that belong to this editor’s fragment.
          for (const [target, keys] of transaction.changed) {
            if (!(target instanceof Y.XmlFragment) || !keys.has(null)) {
              continue;
            }
            let ancestor: Y.XmlFragment | typeof target.parent = target;
            while (ancestor && ancestor !== fragment) {
              ancestor = ancestor.parent;
            }
            if (ancestor !== fragment) {
              continue;
            }

            const unsupported = findUnsupportedNode(target, view.state.schema);
            if (unsupported !== undefined) {
              // y-prosemirror deletes unknown nodes as a recovery step. Detach
              // its observer before it sees this transaction, and stop writes
              // from this editor rather than sync an incomplete document.
              stopSync(unsupported);
              return;
            }
          }
        }

        const unsupported =
          unsupportedNode ?? findUnsupportedNode(fragment, view.state.schema);
        if (unsupported !== undefined) {
          stopSync(unsupported);
        } else {
          doc.on("beforeObserverCalls", beforeObservers);
          bindingView = sync.spec.view?.(view);
        }

        return {
          update(updatedView, previousState) {
            if (unsupportedNode === undefined) {
              bindingView?.update?.(updatedView, previousState);
            }
          },
          destroy() {
            disposed = true;
            doc.off("beforeObserverCalls", beforeObservers);
            bindingView?.destroy?.();
            releaseEditingLock?.();
          },
        };
      },
    });

    return {
      key: "ySync",
      store,
      isSyncBlocked: () => unsupportedNode !== undefined,
      prosemirrorPlugins: [guardedSync],
      runsBefore: ["default"],
    } as const;
  },
);
