import type { Node } from "@tiptap/pm/model";
import { Plugin, PluginKey, type Transaction } from "@tiptap/pm/state";
import {
  AddMarkStep,
  AddNodeMarkStep,
  AttrStep,
  DocAttrStep,
  RemoveMarkStep,
  RemoveNodeMarkStep,
  ReplaceAroundStep,
  ReplaceStep,
} from "@tiptap/pm/transform";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { uuidv4 } from "lib0/random";
import { isSuggestedDeletionNode } from "../../api/getBlockInfoFromPos.js";
import {
  createExtension,
  type ExtensionOptions,
} from "../../editor/BlockNoteExtension.js";
import { CHILD_CONTAINER_GROUP } from "../../schema/blocks/children.js";

const deletedMark = "y-attributed-delete";

type Range = { from: number; to: number };

function isInlineReplacement(step: ReplaceStep, before: Node) {
  const $from = before.resolve(step.from);
  return (
    $from.parent.inlineContent &&
    step.to <= $from.end() &&
    step.slice.openStart === 0 &&
    step.slice.openEnd === 0 &&
    (!step.slice.content.firstChild || step.slice.content.firstChild.isInline)
  );
}

/** Find structural changes in final-document coordinates, keeping move endpoints separate. */
function structuralRanges(tr: Transaction) {
  const ranges: Range[] = [];
  // Mapping each endpoint through a long suffix is quadratic on bulk edits.
  const rebuildOnStructuralChange = tr.steps.length > 64;
  for (const [index, step] of tr.steps.entries()) {
    function addRange(from: number, to: number) {
      const rest = tr.mapping.slice(index + 1);
      ranges.push({ from: rest.map(from, -1), to: rest.map(to, 1) });
    }

    const changesIdentity =
      (step instanceof AttrStep && step.attr === "id") ||
      ((step instanceof AddNodeMarkStep ||
        step instanceof RemoveNodeMarkStep) &&
        step.mark.type.name === deletedMark);
    if (changesIdentity) {
      if (rebuildOnStructuralChange) {
        return null;
      }
      addRange(step.pos, step.pos + 1);
    } else if (
      step instanceof ReplaceAroundStep ||
      step instanceof ReplaceStep
    ) {
      if (
        step instanceof ReplaceStep &&
        isInlineReplacement(step, tr.docs[index])
      ) {
        continue;
      }
      if (rebuildOnStructuralChange) {
        return null;
      }
      step.getMap().forEach((_oldFrom, _oldTo, from, to) => addRange(from, to));
    } else if (
      !(
        step instanceof AttrStep ||
        step instanceof AddNodeMarkStep ||
        step instanceof RemoveNodeMarkStep ||
        step instanceof AddMarkStep ||
        step instanceof RemoveMarkStep ||
        step instanceof DocAttrStep
      )
    ) {
      // Custom steps may change structure without providing a step map.
      return null;
    }
  }
  return ranges;
}

/**
 * Expand each changed range to the sibling runs it touches, including both
 * sides of a deletion or type change. Keep matching mapped decorations and
 * replace only changed items and owners. Nested runs have separate siblings,
 * so a window covering an ancestor run does not by itself invalidate them.
 */
function repair(
  doc: Node,
  mapped: DecorationSet,
  { from, to }: Range,
  prefix: string,
  preserveOuterId: boolean,
  listTypes: ReadonlySet<string>,
) {
  const visited = new Set<number>();
  const owners = new Map<number, Decoration>();
  const items = new Map<number, Decoration>();
  let searchFrom = from;
  let searchTo = to;

  function listType(node: Node) {
    const type = node.firstChild?.type.name;
    // The diff viewer can retain deleted copies with the same block ID.
    // Leave those copies outside the live list's ownership.
    return node.type.name === "blockContainer" &&
      type &&
      listTypes.has(type) &&
      !isSuggestedDeletionNode(node)
      ? type
      : undefined;
  }

  function visitRun(parent: Node, index: number, pos: number) {
    if (visited.has(pos)) {
      return;
    }
    const siblings = parent.children;
    const type = listType(siblings[index]);
    if (!type) {
      searchFrom = Math.min(searchFrom, pos);
      searchTo = Math.max(searchTo, pos);
      visited.add(pos);
      return;
    }

    let start = pos;
    while (index > 0 && listType(siblings[index - 1]) === type) {
      start -= siblings[--index].nodeSize;
    }
    const ids: string[] = [];
    let next = start;
    for (; index < siblings.length; index++) {
      const sibling = siblings[index];
      if (listType(sibling) !== type) {
        break;
      }
      visited.add(next);
      // A structural command can create a block before UniqueID assigns its ID.
      const blockId: unknown = sibling.attrs.id;
      if (typeof blockId === "string" && blockId) {
        const id = `${prefix}${blockId}`;
        ids.push(id);
        items.set(
          next,
          Decoration.node(
            next,
            next + sibling.nodeSize,
            {
              // A wrapper preserves the block's own DOM ID with setIdAttribute.
              ...(preserveOuterId && { nodeName: "div" }),
              role: "listitem",
              id,
            },
            { key: id },
          ),
        );
      }
      next += sibling.nodeSize;
    }
    if (ids.length) {
      const owns = ids.join(" ");
      owners.set(
        start,
        Decoration.widget(
          start,
          (view) => {
            const owner = view.dom.ownerDocument.createElement("div");
            owner.setAttribute("role", "list");
            owner.setAttribute("aria-owns", owns);
            // The empty owner takes up no space but stays in the accessibility tree.
            owner.style.position = "absolute";
            return owner;
          },
          { key: owns, side: 1 },
        ),
      );
    }
    searchFrom = Math.min(searchFrom, start);
    searchTo = Math.max(searchTo, next - 1);
  }

  // Include both sides of a deletion: its new range can be empty, but
  // the two runs it separated may now be one.
  doc.nodesBetween(
    Math.max(0, from - 1),
    Math.min(doc.content.size, to + 1),
    (node, pos, parent, index) => {
      if (!parent?.type.isInGroup(CHILD_CONTAINER_GROUP)) {
        // List items cannot occur inside a textblock.
        return node.inlineContent ? false : undefined;
      }
      const end = pos + node.nodeSize;
      const contentEnd = pos + 1 + (node.firstChild?.nodeSize ?? 0);
      if (contentEnd < from && end > to + 1) {
        // A nested edit doesn't affect the ancestor's run.
        return true;
      }
      visitRun(parent, index, pos);
      // A type change can replace only the block's content. Its neighbors
      // may start beyond the traversal window, especially with children.
      if (pos <= to && contentEnd >= from) {
        if (index > 0) {
          visitRun(
            parent,
            index - 1,
            pos - parent.children[index - 1].nodeSize,
          );
        }
        if (index + 1 < parent.childCount) {
          visitRun(parent, index + 1, end);
        }
      }
      return true;
    },
  );

  const remove: Decoration[] = [];
  for (const existing of mapped.find(searchFrom, searchTo)) {
    const pos = existing.from;
    const widget = pos === existing.to;
    if (!visited.has(pos)) {
      // A deletion can leave an owner at a position with no block.
      if (widget && from <= pos && pos <= to) {
        remove.push(existing);
      }
      continue;
    }
    const desired = widget ? owners : items;
    const replacement = desired.get(pos);
    if (
      replacement &&
      replacement.to === existing.to &&
      replacement.spec.key === existing.spec.key
    ) {
      desired.delete(pos);
    } else {
      remove.push(existing);
    }
  }
  return mapped
    .remove(remove)
    .add(doc, [...items.values(), ...owners.values()]);
}

export const ListAccessibilityExtension = createExtension(
  ({ editor, options }: ExtensionOptions<{ preserveOuterId: boolean }>) => {
    const listTypes = new Set(
      Object.entries(editor.blockImplementations)
        .filter(
          ([, { config, implementation }]) =>
            !config.layoutOnly && implementation.meta?.listItem,
        )
        .map(([type]) => type),
    );
    if (!listTypes.size) {
      return { key: "listAccessibility" };
    }
    const prefix = `bn-list-${uuidv4()}-`;
    function build(doc: Node) {
      return repair(
        doc,
        DecorationSet.empty,
        { from: 0, to: doc.content.size },
        prefix,
        options.preserveOuterId,
        listTypes,
      );
    }
    return {
      key: "listAccessibility",
      prosemirrorPlugins: [
        new Plugin<DecorationSet>({
          key: new PluginKey("listAccessibility"),
          state: {
            init(_config, { doc }) {
              return build(doc);
            },
            apply(tr, previous) {
              if (!tr.docChanged) {
                return previous;
              }
              const ranges = structuralRanges(tr);
              if (!ranges) {
                return build(tr.doc);
              }
              let decorations = previous.map(tr.mapping, tr.doc);
              // Each edit repairs its own neighborhood in the final document.
              // Overlapping neighborhoods retain already-correct decorations.
              for (const range of ranges) {
                decorations = repair(
                  tr.doc,
                  decorations,
                  range,
                  prefix,
                  options.preserveOuterId,
                  listTypes,
                );
              }
              return decorations;
            },
          },
          props: {
            decorations(state) {
              return this.getState(state);
            },
          },
        }),
      ],
    };
  },
);
