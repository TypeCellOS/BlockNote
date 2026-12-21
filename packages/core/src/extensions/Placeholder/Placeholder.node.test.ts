// @vitest-environment node
import { EditorState, type Plugin } from "prosemirror-state";
import type { DecorationSet } from "prosemirror-view";
import { expect, vi } from "vite-plus/test";

import { PlaceholderExtension } from "./Placeholder.js";

function expectCachedHeadings(
  plugin: Plugin<DecorationSet>,
  state: EditorState,
) {
  const expected: number[][] = [];
  state.doc.descendants((node, pos) => {
    if (node.type.name === "heading" && node.content.size === 0) {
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

it("tracks type changes, edits and deletion of nested headings", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    initialContent: [
      {
        id: "parent",
        type: "paragraph",
        children: [{ id: "child", type: "paragraph" }],
      },
      { type: "heading" },
    ],
  });
  const plugin =
    editor.getExtension(PlaceholderExtension)!.prosemirrorPlugins[0];
  let state = EditorState.create({
    doc: editor.transact((tr) => tr.doc),
    plugins: [plugin],
  });
  for (const edit of [
    () => editor.updateBlock("child", { type: "heading" }),
    () => editor.updateBlock("child", { type: "heading", props: { level: 2 } }),
    () => editor.updateBlock("child", { content: "nested" }),
    () => editor.updateBlock("child", { content: [] }),
    () => editor.updateBlock("child", { content: "\n" }),
    () => editor.updateBlock("child", { content: [] }),
    () => editor.removeBlocks(["parent"]),
  ]) {
    const transaction = editor.transact((tr) => {
      edit();
      return tr;
    });
    state = state.apply(transaction);
    expectCachedHeadings(plugin, state);
  }
});

it.for([
  ["paragraph", "local"],
  ["paragraph", "whole-document replacement"],
  ["heading", "local"],
  ["heading", "whole-document replacement"],
] as const)(
  "caches only type-specific placeholders and limits typing checks (%s, %s)",
  async ([type, mode], { setupEditor, onTestFinished }) => {
    const { editor } = await setupEditor({
      initialContent: Array.from({ length: 1000 }, (_, i) => ({
        id: `block-${i}`,
        type,
      })),
    });
    const plugin =
      editor.getExtension(PlaceholderExtension)!.prosemirrorPlugins[0];
    let state = EditorState.create({
      doc: editor.transact((tr) => tr.doc),
      plugins: [plugin],
    });
    const initial = plugin.getState(state);
    expectCachedHeadings(plugin, state);
    editor.setTextCursorPosition("block-500", "start");
    const selection = editor.transact((tr) => tr.selection);
    state = state.apply(state.tr.setSelection(selection));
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

    const typed = state.tr.insertText("x");
    // y-prosemirror can replace the entire document for one remote character.
    const tr =
      mode === "local"
        ? typed
        : state.tr.replaceWith(0, state.doc.content.size, typed.doc.content);
    const visit = vi.spyOn(tr.doc, "nodesBetween");
    onTestFinished(() => {
      visit.mockRestore();
    });
    state = state.apply(tr);
    expect(visit).toHaveBeenCalledTimes(1);
    const [from, to] = visit.mock.calls[0];
    expect(to - from).toBeLessThan(10);
    expectCachedHeadings(plugin, state);
  },
);

it("keeps a nested heading placeholder when a split is undone in the same transaction", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    initialContent: [{ type: "paragraph", children: [{ type: "heading" }] }],
  });
  const plugin =
    editor.getExtension(PlaceholderExtension)!.prosemirrorPlugins[0];
  const doc = editor.transact((tr) => tr.doc);
  const state = EditorState.create({ doc, plugins: [plugin] });
  const before = plugin.getState(state)!.find();
  expect(before).toMatchObject([{ from: 6, to: 8 }]);

  // Split the parent, then delete the new empty sibling.
  const next = state.apply(state.tr.split(3, 2).delete(1, 5));
  expect(next.doc.eq(doc)).toBe(true);
  expect(plugin.getState(next)!.find()).toEqual(before);
});

it("reuses identical replacements and maps overlapping runs of repeated content", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    initialContent: [
      { type: "heading" },
      { id: "middle", type: "heading", content: "aaa" },
      { type: "heading" },
    ],
  });
  const plugin =
    editor.getExtension(PlaceholderExtension)!.prosemirrorPlugins[0];
  let state = EditorState.create({
    doc: editor.transact((tr) => tr.doc),
    plugins: [plugin],
  });
  const initial = plugin.getState(state);
  state = state.apply(
    state.tr.replaceWith(0, state.doc.content.size, state.doc.content),
  );
  expect(plugin.getState(state)).toBe(initial);
  for (const text of ["aaaa", "aa", "", undefined]) {
    if (text === undefined) {
      editor.removeBlocks(["middle"]);
    } else {
      editor.updateBlock("middle", { content: text });
    }
    const content = editor.transact((tr) => tr.doc.content);
    state = state.apply(
      state.tr.replaceWith(0, state.doc.content.size, content),
    );
    expectCachedHeadings(plugin, state);
  }
});

it("keeps mapped emptiness correct at split/join boundaries and across multiple steps", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    initialContent: [
      { type: "heading" },
      { type: "heading", content: "middle" },
      { type: "heading" },
    ],
  });
  const plugin =
    editor.getExtension(PlaceholderExtension)!.prosemirrorPlugins[0];
  let state = EditorState.create({
    doc: editor.transact((tr) => tr.doc),
    plugins: [plugin],
  });
  // Split and join both the heading and its block container.
  state = state.apply(state.tr.split(3, 2));
  expectCachedHeadings(plugin, state);
  state = state.apply(state.tr.join(5, 2));
  expectCachedHeadings(plugin, state);
  const tr = state.tr.insertText("first", 3);
  state = state.apply(tr.insertText("last", tr.doc.content.size - 3));
  expectCachedHeadings(plugin, state);
  state = state.apply(state.tr.delete(3, state.doc.content.size - 3));
  expectCachedHeadings(plugin, state);
  state = state.apply(state.tr.split(3, 2).split(7, 2));
  expectCachedHeadings(plugin, state);
  state = state.apply(state.tr.delete(5, 9));
  expectCachedHeadings(plugin, state);
});
