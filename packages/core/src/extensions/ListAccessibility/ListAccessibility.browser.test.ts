import { expect } from "vite-plus/test";
import { BlockNoteSchema } from "../../blocks/BlockNoteSchema.js";
import type { PartialBlock } from "../../blocks/defaultBlocks.js";
import "../../editor/Block.css";
import { createBlockSpec } from "../../schema/blocks/createSpec.js";
import { AttributionExtension } from "../../y/extensions/AttributionExtension.js";

const nestedLists: PartialBlock[] = [
  {
    id: "outer",
    type: "bulletListItem",
    content: "Outer",
    children: [
      { id: "one", type: "numberedListItem", content: "One" },
      { id: "two", type: "numberedListItem", content: "Two" },
      { id: "check", type: "checkListItem", content: "Check" },
    ],
  },
  { id: "sibling", type: "bulletListItem", content: "Sibling" },
  { id: "break", type: "paragraph", content: "Break" },
  { id: "last", type: "bulletListItem", content: "Last" },
];

function omitGeneratedMarkers(root: HTMLElement) {
  // Browser accessibility snapshots differ in whether they include CSS
  // markers as text. The marker styling is covered separately below.
  root.classList.add("test-list-semantics");
  const style = document.createElement("style");
  style.textContent =
    ".test-list-semantics .bn-block-content::before { content: none !important; }";
  root.prepend(style);
}

function listRuns(root: HTMLElement) {
  return [...root.querySelectorAll('[role="list"][aria-owns]')].map((owner) =>
    owner
      .getAttribute("aria-owns")!
      .split(" ")
      .map((id) => {
        const matches = root.querySelectorAll(`#${CSS.escape(id)}`);
        expect(matches).toHaveLength(1);
        expect(matches[0].getAttribute("role")).toBe("listitem");
        return matches[0]
          .querySelector('[data-node-type="blockContainer"]')
          ?.getAttribute("data-id");
      }),
  );
}

it("preserves explicit numbering in a nested list", async ({ setupEditor }) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    animations: false,
    initialContent: [
      {
        type: "bulletListItem",
        content: "Nested list",
        children: [
          { type: "numberedListItem", props: { start: 4 }, content: "One" },
          { type: "numberedListItem", content: "Two" },
        ],
      },
    ],
  });
  const root = editor.domElement!;
  root.classList.add("bn-editor");
  const markers = [
    ...root.querySelectorAll('[data-content-type="numberedListItem"]'),
  ].map((item) =>
    getComputedStyle(item, "::before").content.replace(/[" ]/g, ""),
  );
  expect(markers).toEqual(["4.", "5."]);
});

it("includes custom blocks that opt into list accessibility", async ({
  setupEditor,
}) => {
  const taskItem = createBlockSpec(
    { type: "taskItem", propSchema: {}, content: "inline" },
    {
      meta: { listItem: true },
      render() {
        const dom = document.createElement("p");
        return { dom, contentDOM: dom };
      },
    },
  )();
  const { editor } = await setupEditor({
    mountType: "dom",
    schema: BlockNoteSchema.create().extend({ blockSpecs: { taskItem } }),
    initialContent: [
      { id: "first", type: "bulletListItem", content: "First" },
      { id: "custom", type: "taskItem", content: "Custom" },
      { id: "another", type: "taskItem", content: "Another" },
      { id: "second", type: "bulletListItem", content: "Second" },
    ],
  });
  const exported = document.createElement("div");
  exported.innerHTML = editor.blocksToFullHTML(editor.document);
  for (const root of [editor.domElement!, exported]) {
    expect(listRuns(root)).toEqual([
      ["first"],
      ["custom", "another"],
      ["second"],
    ]);
  }
});

it("exposes nested runs in order, with each item appearing once", async ({
  setupEditor,
  page,
}) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    domAttributes: { editor: { "aria-label": "Lists" } },
    initialContent: nestedLists,
  });
  expect(listRuns(editor.domElement!)).toEqual([
    ["outer", "sibling"],
    ["one", "two"],
    ["check"],
    ["last"],
  ]);
  await expect.element(page.getByRole("textbox", { name: "Lists" }))
    .toMatchAriaInlineSnapshot(`
      - textbox "Lists":
        - list:
          - listitem:
            - paragraph: Outer
            - list:
              - listitem:
                - paragraph: One
              - listitem:
                - paragraph: Two
            - list:
              - listitem:
                - checkbox
                - paragraph: Check
          - listitem:
            - paragraph: Sibling
        - paragraph: Break
        - list:
          - listitem:
            - paragraph: Last
    `);
});

it("exposes the same nested runs when the mounted editor is read-only", async ({
  setupEditor,
  page,
}) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    domAttributes: { editor: { "aria-label": "Read-only lists" } },
    initialContent: nestedLists,
  });
  editor.isEditable = false;
  expect(editor.domElement?.isContentEditable).toBe(false);
  omitGeneratedMarkers(editor.domElement!);
  await expect.element(page.getByRole("document", { name: "Read-only lists" }))
    .toMatchAriaInlineSnapshot(`
      - document "Read-only lists":
        - list:
          - listitem:
            - paragraph: Outer
            - list:
              - listitem:
                - paragraph: One
              - listitem:
                - paragraph: Two
            - list:
              - listitem:
                - checkbox
                - paragraph: Check
          - listitem:
            - paragraph: Sibling
        - paragraph: Break
        - list:
          - listitem:
            - paragraph: Last
    `);
});

function mountExport(html: string) {
  const preview = document.createElement("section");
  preview.setAttribute("aria-label", "Exported lists");
  preview.innerHTML = html;
  omitGeneratedMarkers(preview);
  document.body.append(preview);
  return () => preview.remove();
}

it("preserves nested list semantics and block data in blocksToFullHTML", async ({
  setupEditor,
  page,
  onTestFinished,
}) => {
  const { editor } = await setupEditor({
    mountType: false,
    initialContent: nestedLists,
  });
  const html = editor.blocksToFullHTML(editor.document);
  expect(editor.tryParseHTMLToBlocks(html)).toEqual(editor.document);
  const secondExport = editor.blocksToFullHTML(editor.document);
  // Keep the relationship IDs in the snapshot, with a deterministic prefix.
  const exportScope = /bn-export-list-[\da-f-]{36}-/g;
  const scopes = new Set(html.match(exportScope));
  expect(scopes.size).toBe(1);
  expect(new Set(secondExport.match(exportScope))).not.toEqual(scopes);
  expect(html.replace(exportScope, "bn-export-list-")).toMatchInlineSnapshot(
    `"<div class="bn-block-group" data-node-type="blockGroup"><div role="list" aria-owns="bn-export-list-1 bn-export-list-2" style="position: absolute;"></div><div class="bn-block-outer" data-node-type="blockOuter" data-id="outer" id="bn-export-list-1" role="listitem"><div class="bn-block" data-node-type="blockContainer" data-id="outer"><div class="bn-block-content" data-content-type="bulletListItem"><p class="bn-inline-content">Outer</p></div><div class="bn-block-group" data-node-type="blockGroup"><div role="list" aria-owns="bn-export-list-3 bn-export-list-4" style="position: absolute;"></div><div class="bn-block-outer" data-node-type="blockOuter" data-id="one" id="bn-export-list-3" role="listitem"><div class="bn-block" data-node-type="blockContainer" data-id="one"><div class="bn-block-content" data-content-type="numberedListItem" data-index="1"><p class="bn-inline-content">One</p></div></div></div><div class="bn-block-outer" data-node-type="blockOuter" data-id="two" id="bn-export-list-4" role="listitem"><div class="bn-block" data-node-type="blockContainer" data-id="two"><div class="bn-block-content" data-content-type="numberedListItem" data-index="2"><p class="bn-inline-content">Two</p></div></div></div><div role="list" aria-owns="bn-export-list-5" style="position: absolute;"></div><div class="bn-block-outer" data-node-type="blockOuter" data-id="check" id="bn-export-list-5" role="listitem"><div class="bn-block" data-node-type="blockContainer" data-id="check"><div class="bn-block-content" data-content-type="checkListItem"><div contenteditable="false"><input type="checkbox" disabled=""></div><p class="bn-inline-content">Check</p></div></div></div></div></div></div><div class="bn-block-outer" data-node-type="blockOuter" data-id="sibling" id="bn-export-list-2" role="listitem"><div class="bn-block" data-node-type="blockContainer" data-id="sibling"><div class="bn-block-content" data-content-type="bulletListItem"><p class="bn-inline-content">Sibling</p></div></div></div><div class="bn-block-outer" data-node-type="blockOuter" data-id="break"><div class="bn-block" data-node-type="blockContainer" data-id="break"><div class="bn-block-content" data-content-type="paragraph"><p class="bn-inline-content">Break</p></div></div></div><div role="list" aria-owns="bn-export-list-6" style="position: absolute;"></div><div class="bn-block-outer" data-node-type="blockOuter" data-id="last" id="bn-export-list-6" role="listitem"><div class="bn-block" data-node-type="blockContainer" data-id="last"><div class="bn-block-content" data-content-type="bulletListItem"><p class="bn-inline-content">Last</p></div></div></div></div>"`,
  );
  onTestFinished(mountExport(html));
  await expect.element(page.getByRole("region", { name: "Exported lists" }))
    .toMatchAriaInlineSnapshot(`
      - region "Exported lists":
        - list:
          - listitem:
            - paragraph: Outer
            - list:
              - listitem:
                - paragraph: One
              - listitem:
                - paragraph: Two
            - list:
              - listitem:
                - checkbox [disabled]
                - paragraph: Check
          - listitem:
            - paragraph: Sibling
        - paragraph: Break
        - list:
          - listitem:
            - paragraph: Last
    `);
});

it("captures the HTML and accessibility baseline for blocksToHTMLLossy", async ({
  setupEditor,
  page,
  onTestFinished,
}) => {
  const { editor } = await setupEditor({
    mountType: false,
    initialContent: nestedLists,
  });
  const html = editor.blocksToHTMLLossy(editor.document);
  expect(html).toMatchInlineSnapshot(
    `"<ul><li><p class="bn-inline-content">Outer</p><ol><li data-nesting-level="1"><p class="bn-inline-content">One</p></li><li data-nesting-level="1"><p class="bn-inline-content">Two</p></li></ol><ul><li data-nesting-level="1"><input type="checkbox"><p class="bn-inline-content">Check</p></li></ul></li><li><p class="bn-inline-content">Sibling</p></li></ul><p>Break</p><ul><li><p class="bn-inline-content">Last</p></li></ul>"`,
  );
  onTestFinished(mountExport(html));
  await expect.element(page.getByRole("region", { name: "Exported lists" }))
    .toMatchAriaInlineSnapshot(`
      - region "Exported lists":
        - list:
          - listitem:
            - paragraph: Outer
            - list:
              - listitem:
                - paragraph: One
              - listitem:
                - paragraph: Two
            - list:
              - listitem:
                - checkbox
                - paragraph: Check
          - listitem:
            - paragraph: Sibling
        - paragraph: Break
        - list:
          - listitem:
            - paragraph: Last
    `);
});

it("repairs splits, joins, and first-item deletion while keeping unrelated decorations", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    animations: false,
    initialContent: [
      { id: "a", type: "bulletListItem", content: "A" },
      { id: "b", type: "bulletListItem", content: "B" },
      { id: "c", type: "bulletListItem", content: "C" },
      { id: "other", type: "toggleListItem", content: "Other" },
    ],
  });
  const root = editor.domElement!;
  const unrelatedItem = root.querySelector(
    '[role="listitem"][data-id="other"]',
  );
  const getLastOwner = () => [...root.querySelectorAll('[role="list"]')].at(-1);
  const lastOwner = getLastOwner();
  const cId = root.querySelector('[role="listitem"][data-id="c"]')?.id;

  editor.updateBlock("b", { type: "paragraph" });
  expect(listRuns(root)).toEqual([["a"], ["c"], ["other"]]);

  editor.removeBlocks(["b"]);
  expect(listRuns(root)).toEqual([["a", "c"], ["other"]]);

  editor.removeBlocks(["a"]);
  expect(listRuns(root)).toEqual([["c"], ["other"]]);
  expect(root.querySelector('[role="listitem"][data-id="c"]')?.id).toBe(cId);
  expect(getLastOwner()).toBe(lastOwner);
  expect(root.querySelector('[role="listitem"][data-id="other"]')).toBe(
    unrelatedItem,
  );
});

it("keeps the intervening owner when moving an item between distant runs", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    initialContent: [
      { id: "a", type: "bulletListItem" },
      { id: "b", type: "bulletListItem" },
      { type: "paragraph", content: "Before the intervening list" },
      { id: "middle", type: "numberedListItem" },
      { type: "paragraph", content: "After the intervening list" },
      { id: "c", type: "bulletListItem" },
    ],
  });
  const root = editor.domElement!;
  const middleOwner = root.querySelectorAll('[role="list"]')[1];
  const block = editor.getBlock("b")!;
  editor.transact(() => {
    editor.removeBlocks(["b"]);
    editor.insertBlocks([block], "c", "after");
  });
  expect(listRuns(root)).toEqual([["a"], ["middle"], ["c", "b"]]);
  expect(root.querySelectorAll('[role="list"]')[1]).toBe(middleOwner);
});

it("repairs overlapping edits to one run while keeping its nested owner", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    initialContent: [
      { id: "a", type: "bulletListItem" },
      {
        id: "b",
        type: "bulletListItem",
        children: [{ id: "child", type: "bulletListItem" }],
      },
      { id: "c", type: "bulletListItem" },
    ],
  });
  const root = editor.domElement!;
  const nestedOwner = root.querySelectorAll('[role="list"]')[1];

  editor.transact(() => {
    editor.insertBlocks([{ id: "x", type: "bulletListItem" }], "a", "after");
    editor.insertBlocks([{ id: "y", type: "bulletListItem" }], "c", "before");
  });

  expect(listRuns(root)).toEqual([["a", "x", "b", "y", "c"], ["child"]]);
  expect(root.querySelectorAll('[role="list"]')[1]).toBe(nestedOwner);
});

it("updates both sibling groups when nesting and unnesting an item", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    initialContent: [
      { id: "a", type: "bulletListItem", content: "A" },
      { id: "b", type: "bulletListItem", content: "B" },
      { id: "c", type: "bulletListItem", content: "C" },
    ],
  });
  const root = editor.domElement!;
  editor.setTextCursorPosition("b");
  editor.nestBlock();
  expect(listRuns(root)).toEqual([["a", "c"], ["b"]]);
  editor.unnestBlock();
  expect(listRuns(root)).toEqual([["a", "b", "c"]]);
});

it("keeps retained deletion copies out of live list ownership", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    extensions: [AttributionExtension({ resolveUsers: async () => [] })],
    initialContent: [
      { id: "original", type: "bulletListItem", content: "Item" },
      { id: "first-break", type: "paragraph" },
      { id: "second-break", type: "paragraph" },
    ],
  });
  const root = editor.domElement!;
  // Model the retained copies that suggestion mode inserts at old locations.
  editor.transact((tr) => {
    const original = tr.doc.firstChild!.firstChild!;
    const deletion = editor.pmSchema.marks["y-attributed-delete"].create({
      userIds: ["alice"],
    });
    tr.insert(tr.doc.content.size - 1, original.mark([deletion]));
    tr.insert(1, original.mark([deletion]));
  });
  expect(listRuns(root)).toEqual([["original"]]);
  expect(root.querySelectorAll('[role="listitem"]')).toHaveLength(1);
  const liveId = root.querySelector('[role="listitem"]')?.id;

  editor.transact((tr) =>
    tr.delete(1, 1 + tr.doc.firstChild!.firstChild!.nodeSize),
  );

  expect(listRuns(root)).toEqual([["original"]]);
  expect(root.querySelector('[role="listitem"]')?.id).toBe(liveId);
});

it("keeps the owner while typing and repairs the run on Enter and Backspace", async ({
  setupEditor,
  userEvent,
}) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    initialContent: [
      { id: "a", type: "bulletListItem", content: "A" },
      { id: "b", type: "bulletListItem", content: "B" },
    ],
  });
  const root = editor.domElement!;
  const originalOwner = root.querySelector('[role="list"]');
  editor.setTextCursorPosition("a", "end");
  editor.focus();
  await userEvent.keyboard("x");
  expect(root.querySelector('[role="list"]')).toBe(originalOwner);
  expect(listRuns(root)).toEqual([["a", "b"]]);

  await userEvent.keyboard("{Enter}");
  const split = editor.getTextCursorPosition().block;
  expect(listRuns(root)).toEqual([["a", split.id, "b"]]);
  await userEvent.keyboard("{Backspace}");
  expect(listRuns(root)).toEqual([["a"], ["b"]]);
  await userEvent.keyboard("{Backspace}");
  expect(listRuns(root)).toEqual([["a", "b"]]);
});

it("scopes list IDs per editor and preserves consumer and block attributes", async ({
  setupEditor,
}) => {
  const blockId = "d71f4362-9192-4c36-88a5-f3caccba1487";
  const initialContent: PartialBlock[] = [
    { id: blockId, type: "bulletListItem", content: "Same" },
  ];
  const options = {
    mountType: "dom" as const,
    initialContent,
    setIdAttribute: true,
    domAttributes: { block: { class: "consumer-style", "aria-label": "Item" } },
  };
  const first = (await setupEditor(options)).editor;
  const second = (await setupEditor(options)).editor;
  for (const editor of [first, second]) {
    const root = editor.domElement!;
    expect(listRuns(root)).toEqual([[blockId]]);
    const item = root.querySelector('[role="listitem"]');
    const outer = item?.querySelector(".bn-block-outer");
    expect(outer?.id).toBe(blockId);
    expect(outer?.getAttribute("data-id")).toBe(blockId);
    const block = item?.querySelector(".bn-block.consumer-style");
    expect(block?.getAttribute("aria-label")).toBe("Item");
    expect(block?.id).toBe(blockId);
    expect(item?.getBoundingClientRect().height).toBeGreaterThan(0);
    expect(editor.document[0].id).toBe(blockId);
  }
  const exported = document.createElement("div");
  exported.innerHTML = first.blocksToFullHTML(first.document);
  expect(listRuns(exported)).toEqual([[blockId]]);
  expect(
    exported.querySelector('[role="listitem"] > .bn-block-outer')?.id,
  ).toBe(blockId);
  expect(first.tryParseHTMLToBlocks(exported.innerHTML)).toEqual(
    first.document,
  );
  expect(first.domElement!.querySelector('[role="listitem"]')?.id).not.toBe(
    second.domElement!.querySelector('[role="listitem"]')?.id,
  );
});
