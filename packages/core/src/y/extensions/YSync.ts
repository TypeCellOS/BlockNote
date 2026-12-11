import {
  configureYProsemirror,
  syncPlugin,
  ySyncPluginKey,
} from "@y/prosemirror";
import type { Node } from "prosemirror-model";
import {
  type ExtensionOptions,
  createExtension,
} from "../../editor/BlockNoteExtension.js";
import { blockMatchNodes } from "./blockMatchNodes.js";
import { persistentBlockGroups } from "./persistentBlockGroups.js";
import { docToBlocks } from "../../api/nodeConversions/nodeToBlock.js";
import type {
  BlockSchema,
  InlineContentSchema,
  StyleSchema,
} from "../../schema/index.js";
import { CollaborationOptions } from "./index.js";
import { ForkYDocExtension } from "./ForkYDoc.js";
import { LoadingExtension } from "../../extensions/Loading/Loading.js";
import type { CustomAttributions } from "../../pm-nodes/suggestionMarks.js";

/**
 * Maps a Y attribution to BlockNote's `y-attributed-*` mark attrs.
 *
 * The mapper must be deterministic in `(format, attribution)` and emit attrs
 * that exactly match the declared mark schema in YAttributionMarks.ts. Any
 * mismatch causes the sync plugin to fire phantom reconcile dispatches in a
 * loop. See ATTRIBUTION.md in @y/prosemirror.
 *
 * Crucially the marks carry only stable identity (`userIds`, plus `format` for
 * the modification mark) — *not* user colors. Colors resolve asynchronously
 * from the {@link UserStore}, so baking them in here would make the mapper's
 * output change under a fixed `(format, attribution)` once a user loads, which
 * is exactly the non-determinism that triggers the reconcile loop. Instead the
 * `AttributionExtension` applies colors as a decoration layer that can
 * update independently of the mark representation.
 */
/**
 * Whether a ProseMirror document is BlockNote's initial (empty) state:
 * a single empty paragraph block. Ids and props are deliberately ignored —
 * a freshly mounted editor mints a random block id, but that skeleton still
 * carries no real content and must not be written into an empty Y fragment.
 * Anything more (extra blocks, non-empty text, a non-paragraph block, nested
 * children) counts as real content and syncs immediately.
 */
function isInitialBlockNoteDoc<
  BSchema extends BlockSchema,
  I extends InlineContentSchema,
  S extends StyleSchema,
>(doc: Node): boolean {
  const blocks = docToBlocks<BSchema, I, S>(doc);
  const block = blocks.length === 1 ? blocks[0] : undefined;
  if (!block || block.type !== "paragraph" || block.children.length !== 0) {
    return false;
  }
  const { content } = block;
  return (
    content === undefined ||
    ((typeof content === "string" || Array.isArray(content)) &&
      content.length === 0)
  );
}
/**
 * Maps the attribution of a change to the `y-attributed-*` marks. Each mark
 * keeps the authors of its change and the custom attributions of the
 * store: the attributions besides the authors and the times. A store keeps a
 * custom attribution of a change as `<kind>:<name>`, for example
 * `insert:source` (YHub: the `customAttributions` of a connection), thus an
 * insertion keeps the `insert:` ones and a deletion the `delete:` ones. Yjs
 * gives a format change only its authors.
 */
export const mapAttributionToMark = (
  format: Record<string, unknown> | null,
  attribution: {
    insert?: readonly string[];
    delete?: readonly string[];
    format?: Record<string, readonly string[]>;
    insertAt?: number;
    deleteAt?: number;
    formatAt?: number;
    /** The custom attributions, for example `insert:source`. */
    [name: string]: unknown;
  },
): Record<string, unknown> => {
  const out: Record<string, unknown> = { ...format };

  // Each mark value has all the attributes of its mark: y-prosemirror
  // compares it with the attributes of the mark in the editor.
  if (attribution.insert) {
    out["y-attributed-insert"] = {
      userIds: attribution.insert,
      customAttributions: customAttributionsOf(attribution, "insert"),
    };
  }

  if (attribution.delete) {
    out["y-attributed-delete"] = {
      userIds: attribution.delete,
      customAttributions: customAttributionsOf(attribution, "delete"),
    };
  }

  if (attribution.format) {
    const userIds = [...new Set(Object.values(attribution.format).flat())];
    out["y-attributed-format"] = { userIds, format: attribution.format };
  }

  // A changed attribute of a node: y-prosemirror uses this value for the
  // attribute in the `changes` of `y-attributed-attrs`. It is the value of
  // y-prosemirror (`defaultMapAttrAttribution`), with the custom
  // attributions if the change has them.
  const attributeChange = attribution.insert ? "insert" : "delete";
  const attributeUserIds = attribution[attributeChange];
  if (attributeUserIds) {
    const customAttributions = customAttributionsOf(
      attribution,
      attributeChange,
    );
    out["y-attributed-attrs"] = {
      userIds: [...attributeUserIds],
      timestamp: attribution[`${attributeChange}At`] ?? null,
      ...(customAttributions !== null && { customAttributions }),
    };
  }

  return out;
};

/**
 * The custom attributions of the insertion or of the deletion of a change:
 * its attributions `<kind>:<name>`, by name. `null` for none, the default of
 * the attribute of the mark.
 */
function customAttributionsOf(
  attribution: Record<string, unknown>,
  kind: "insert" | "delete",
): CustomAttributions | null {
  const prefix = `${kind}:`;
  const entries = Object.entries(attribution)
    .filter(([name]) => name.startsWith(prefix))
    .map(([name, value]) => [name.slice(prefix.length), value] as const);
  return entries.length === 0 ? null : Object.fromEntries(entries);
}

export const YSyncExtension = createExtension(
  ({
    options,
    editor,
  }: ExtensionOptions<
    Pick<
      CollaborationOptions,
      | "fragment"
      | "renderer"
      | "suggestionDoc"
      | "provider"
      | "getAttributionMarkClassName"
    >
  >) => {
    // Persist across mounts: after syncing an empty document, the fragment can
    // still be empty and the provider can report unsynced on disconnect.
    let ready = false;
    return {
      key: "ySync",
      fragment: options.fragment,
      mount({ signal }: { signal: AbortSignal }) {
        // Bind early so remote content can arrive, but prevent edits to an
        // empty document that may still be loading. Cached content is safe
        // to edit offline without waiting for the provider.
        const { fragment, provider } = options;
        const synced =
          provider && "synced" in provider ? provider.synced : undefined;
        ready ||= fragment.length > 0 || synced !== false;

        if (!ready && provider) {
          if (!("on" in provider) || typeof provider.on !== "function") {
            throw new Error(
              "YSync: an unsynced provider must support sync events",
            );
          }
          const loading = editor.getExtension(LoadingExtension);
          const releaseLoading = loading?.acquire() ?? (() => {});

          function onSynced(synced: boolean) {
            if (synced !== true || ready || signal.aborted) {
              return;
            }
            ready = true;
            releaseLoading();
          }
          function onContent() {
            onSynced(fragment.length > 0);
          }

          fragment.observe(onContent);
          provider.on("synced", onSynced);
          signal.addEventListener(
            "abort",
            () => {
              fragment.unobserve(onContent);
              if ("off" in provider && typeof provider.off === "function") {
                provider.off("synced", onSynced);
              }
              releaseLoading();
            },
            { once: true },
          );
          // Content or synchronization may have arrived during setup.
          onContent();
          if ("synced" in provider && provider.synced === true) {
            onSynced(true);
          }
        }

        // The sync plugin reconnects an existing configuration when its view is
        // recreated. Do not switch an active suggestion editor back to the
        // base fragment on remount.
        if (
          signal.aborted ||
          ySyncPluginKey.getState(editor.prosemirrorState)?.ytype ||
          editor.getExtension(ForkYDocExtension)?.store.state.isForked
        ) {
          return;
        }

        editor.exec(
          configureYProsemirror({
            ytype: options.fragment,
            // purposefully not passing `renderer` here, this is only for syncing the main doc, not switching to suggestion mode
            // In the future, we may want view suggestion mode to be the default, and then we can decide how to indicate that through the options.
            // For now though, we are leaving suggestion mode as experimental and must be explicitly enabled through the SuggestionsExtension.
          }),
        );
      },
      prosemirrorPlugins: [
        syncPlugin({
          suggestionDoc: options.suggestionDoc,
          mapAttributionToMark,
          // Node-pairing policy for the PM->Y diff: a `blockContainer` whose
          // block-content type changes is treated as a *different* node, so the
          // diff replaces the whole container (deleted + inserted siblings in
          // the blockGroup) instead of producing two block-contents in one
          // container => schema-invalid. No schema change / storage transform
          // needed; `blockContainer` already whitelists the `y-attributed-*`
          // marks. See blockMatchNodes.ts.
          customCompare: blockMatchNodes,
          // Nested `blockGroup`s stay in Y once they exist (hidden while
          // empty) and every new block gets one, so two users nesting a first
          // child under the same block concurrently write into the same
          // group instead of each inserting their own. See
          // persistentBlockGroups.ts.
          transformers: [persistentBlockGroups],
          // Initial-empty gate: a single empty paragraph (any id/props) must
          // not seed an empty Y fragment — see isInitialBlockNoteDoc above
          // and "Initial-content gate" in ProsemirrorRdt's doc.
          isInitialContent: isInitialBlockNoteDoc,
        }),
      ],
      runsBefore: ["default"],
    } as const;
  },
);
