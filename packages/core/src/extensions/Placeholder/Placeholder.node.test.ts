// @vitest-environment node
import { type Node, Schema } from "prosemirror-model";
import {
  EditorState,
  TextSelection,
  type Transaction,
} from "prosemirror-state";
import { expect, vi } from "vite-plus/test";

import type { SetupEditor } from "../../../../../tests/src/commands/node/setupEditor.js";
import { PlaceholderExtension } from "./Placeholder.js";

async function setupPlugin(setupEditor: SetupEditor) {
  const { editor } = await setupEditor();
  return editor.getExtension(PlaceholderExtension)!.prosemirrorPlugins[0];
}
type PlaceholderPlugin = Awaited<ReturnType<typeof setupPlugin>>;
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

function expectCachedHeadings(plugin: PlaceholderPlugin, state: EditorState) {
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
  plugin: PlaceholderPlugin,
  blocks: Node[],
  ...edits: ((tr: Transaction) => Transaction)[]
) {
  let state = EditorState.create({
    doc: schema.node("doc", null, blocks),
    plugins: [plugin],
  });
  expectCachedHeadings(plugin, state);
  for (const edit of edits) {
    state = state.apply(edit(state.tr));
    expectCachedHeadings(plugin, state);
  }
}

it("tracks splits, joins, deletions, type changes, nesting, and replacements", async ({
  setupEditor,
}) => {
  checkEdits(
    await setupPlugin(setupEditor),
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

it.for([
  ["paragraph", "local"],
  ["paragraph", "whole-document replacement"],
  ["heading", "local"],
  ["heading", "whole-document replacement"],
] as const)(
  "caches only type-specific placeholders and limits typing checks (%s, %s)",
  async ([type, mode], { setupEditor, onTestFinished }) => {
    const plugin = await setupPlugin(setupEditor);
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
    expectCachedHeadings(plugin, state);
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

it("reuses identical replacements and maps overlapping runs of repeated content", async ({
  setupEditor,
}) => {
  const plugin = await setupPlugin(setupEditor);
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
    expectCachedHeadings(plugin, state);
  }
  state = state.apply(
    state.tr.replaceWith(0, state.doc.content.size, [empty, empty]),
  );
  expectCachedHeadings(plugin, state);
});

it("keeps mapped emptiness correct at split/join boundaries and across multiple steps", async ({
  setupEditor,
}) => {
  checkEdits(
    await setupPlugin(setupEditor),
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
