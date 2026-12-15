// @vitest-environment node
import { type Node, Schema } from "prosemirror-model";
import {
  EditorState,
  TextSelection,
  type Transaction,
} from "prosemirror-state";
import { afterAll, expect, it, vi } from "vite-plus/test";

import { BlockNoteEditor } from "../../editor/BlockNoteEditor.js";
import { PlaceholderExtension } from "./Placeholder.js";

const editor = BlockNoteEditor.create();
afterAll(() => editor._tiptapEditor.destroy());
const plugin = editor.getExtension(PlaceholderExtension)!.prosemirrorPlugins[0];
const schema = new Schema({
  nodes: {
    doc: { content: "block+" },
    paragraph: { group: "block", content: "inline*" },
    heading: {
      group: "block",
      content: "inline*",
      attrs: { level: { default: 1 } },
    },
    blockquote: { group: "block", content: "block+" },
    text: { group: "inline" },
    hardBreak: { group: "inline", inline: true },
  },
});

function expectCachedHeadings(state: EditorState) {
  const expected: number[][] = [];
  state.doc.descendants((node, pos) => {
    if (node.type === schema.nodes.heading && node.content.size === 0) {
      expected.push([pos, pos + node.nodeSize]);
    }
  });
  expect(
    plugin
      .getState(state)!
      .find()
      .sort((a, b) => a.from - b.from)
      .map((dec) => [dec.from, dec.to]),
  ).toEqual(expected);
}

function checkEdits(
  blocks: Node[],
  ...edits: ((tr: Transaction) => Transaction)[]
) {
  let state = EditorState.create({
    doc: schema.node("doc", null, blocks),
    plugins: [plugin],
  });
  expectCachedHeadings(state);
  for (const edit of edits) {
    state = state.apply(edit(state.tr));
    expectCachedHeadings(state);
  }
}

it("tracks splits, joins, deletions, type changes, nesting, and replacements", () => {
  checkEdits(
    [schema.node("paragraph")],
    (tr) => tr.insertText("hello", 1),
    (tr) => tr.split(3),
    (tr) => tr.delete(1, 3),
    (tr) => tr.setNodeMarkup(0, schema.nodes.heading),
    (tr) => tr.setNodeAttribute(0, "level", 2),
    (tr) => tr.join(2),
    (tr) =>
      tr.replaceWith(0, tr.doc.content.size, [
        schema.node("blockquote", null, [
          schema.node("heading"),
          schema.node("paragraph"),
        ]),
        schema.node("paragraph", null, schema.node("hardBreak")),
        schema.node("paragraph"),
      ]),
    (tr) => tr.insertText("nested", 2),
    (tr) => tr.delete(2, 8),
    (tr) => tr.delete(0, 6),
  );
});

it.each([
  ["paragraph", "local"],
  ["paragraph", "whole-document replacement"],
  ["heading", "local"],
  ["heading", "whole-document replacement"],
] as const)(
  "caches only type-specific placeholders and limits typing checks (%s, %s)",
  (type, mode) => {
    let state = EditorState.create({
      doc: schema.node(
        "doc",
        null,
        Array.from({ length: 1000 }, () =>
          schema.node("blockquote", null, schema.node(type)),
        ),
      ),
      plugins: [plugin],
    });
    const initial = plugin.getState(state);
    expectCachedHeadings(state);
    state = state.apply(
      state.tr.setSelection(TextSelection.create(state.doc, 2002)),
    );
    expect(plugin.getState(state)).toBe(initial);
    state = state.apply(state.tr.setMeta("awareness", true));
    expect(plugin.getState(state)).toBe(initial);
    // The fallback is transient and never duplicates a type-specific one.
    const visible: number[] = [];
    plugin.props.decorations!.call(plugin, state)!.forEachSet((set) => {
      visible.push(...set.find().map((dec) => dec.from));
    });
    expect(visible).toHaveLength(type === "heading" ? 1000 : 1);
    expect(visible).toContain(state.selection.$anchor.before());

    const typed = state.tr.insertText("x", 2002);
    // y-prosemirror can replace the entire document for one remote character.
    const tr =
      mode === "local"
        ? typed
        : state.tr.replaceWith(0, state.doc.content.size, typed.doc.content);
    const visit = vi.spyOn(tr.doc, "nodesBetween");
    state = state.apply(tr);
    expect(visit).toHaveBeenCalledTimes(1);
    const [from, to] = visit.mock.calls[0];
    expect(to - from).toBeLessThan(10);
    visit.mockRestore();
    expectCachedHeadings(state);
  },
);

it("reuses identical replacements and maps overlapping runs of repeated content", () => {
  const empty = schema.node("heading");
  const repeated = schema.node("heading", null, schema.text("aaa"));
  let state = EditorState.create({
    doc: schema.node("doc", null, [empty, repeated, empty]),
    plugins: [plugin],
  });
  const initial = plugin.getState(state);
  state = state.apply(
    state.tr.replaceWith(0, state.doc.content.size, state.doc.content),
  );
  expect(plugin.getState(state)).toBe(initial);
  for (const text of ["aaaa", "aa", ""]) {
    const middle = text
      ? schema.node("heading", null, schema.text(text))
      : empty;
    state = state.apply(
      state.tr.replaceWith(0, state.doc.content.size, [empty, middle, empty]),
    );
    expectCachedHeadings(state);
  }
  state = state.apply(
    state.tr.replaceWith(0, state.doc.content.size, [empty, empty]),
  );
  expectCachedHeadings(state);
});

it("keeps mapped emptiness correct at split/join boundaries and across multiple steps", () => {
  checkEdits(
    [
      schema.node("heading"),
      schema.node("heading", null, schema.text("middle")),
      schema.node("heading"),
    ],
    (tr) => tr.split(1),
    (tr) => tr.join(2),
    (tr) => {
      tr.insertText("first", 1);
      return tr.insertText("last", tr.doc.content.size - 1);
    },
    (tr) => tr.delete(1, tr.doc.content.size - 1),
    (tr) => tr.split(1).split(3),
    // Both surviving headings touch the collapsed deletion range.
    (tr) => tr.delete(2, 4),
  );
});
