import { Plugin, type Transaction } from "prosemirror-state";
import { expect, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";
import * as Y from "yjs";

import { withCollaboration } from "../yjs/index.js";
import { createExtension } from "./BlockNoteExtension.js";

it("adds id attribute when requested", async ({ setupEditor }) => {
  const { editor } = await setupEditor({
    mountType: false,
    setIdAttribute: true,
  });
  const blocks = editor.tryParseMarkdownToBlocks(
    "This is a normal text\n\n# And this is a large heading",
  );
  editor.replaceBlocks(editor.document, blocks);
  expect(editor.blocksToFullHTML(editor.document)).toMatchInlineSnapshot(
    `"<div class="bn-block-group" data-node-type="blockGroup"><div class="bn-block-outer" data-node-type="blockOuter" data-id="1" id="1"><div class="bn-block" data-node-type="blockContainer" data-id="1" id="1"><div class="bn-block-content" data-content-type="paragraph"><p class="bn-inline-content">This is a normal text</p></div></div></div><div class="bn-block-outer" data-node-type="blockOuter" data-id="2" id="2"><div class="bn-block" data-node-type="blockContainer" data-id="2" id="2"><div class="bn-block-content" data-content-type="heading"><h1 class="bn-inline-content">And this is a large heading</h1></div></div></div></div>"`,
  );
});

it("onMount and onUnmount", async ({ setupEditor }) => {
  const { editor } = await setupEditor({ mountType: false });
  let mounted = false;
  const onUnmount = vi.fn();
  editor.onMount(() => {
    mounted = true;
  });
  editor.onUnmount(onUnmount);
  editor.mount(document.createElement("div"));
  expect(mounted).toBe(true);
  expect(onUnmount).not.toHaveBeenCalled();
  editor.unmount();
  await expect.poll(() => onUnmount.mock.calls.length, { interval: 5 }).toBe(1);
});

it("sets an initial block id when using Y.js", async ({ setupEditor }) => {
  const doc = new Y.Doc();
  const fragment = doc.getXmlFragment("doc");
  let transactionCount = 0;
  const { editor } = await setupEditor({
    mountType: "dom",
    ...withCollaboration({
      collaboration: {
        fragment,
        user: { name: "Hello", color: "#FFFFFF" },
      },
      _tiptapOptions: {
        onTransaction: () => {
          transactionCount++;
        },
      },
    }),
  });
  expect(editor.document).toEqual([
    {
      id: "initialBlockId",
      type: "paragraph",
      props: {
        backgroundColor: "default",
        textAlignment: "left",
        textColor: "default",
      },
      content: [],
      children: [],
    },
  ]);
  expect(transactionCount).toBe(1);
  // The fragment should not be modified yet, since the editor's content is only the initial content
  expect(fragment.toJSON()).toMatchInlineSnapshot(`""`);

  editor.replaceBlocks(editor.document, [
    {
      type: "paragraph",
      content: [{ text: "Hello", styles: {}, type: "text" }],
    },
  ]);
  expect(transactionCount).toBe(2);
  // Only after a real modification is made, will the fragment be updated
  expect(fragment.toJSON()).toMatch(
    /^<blockgroup><blockcontainer id="[^"]+"><paragraph backgroundColor="default" textAlignment="left" textColor="default">Hello<\/paragraph><\/blockcontainer><\/blockgroup>$/,
  );
});

it("reports the original and appended onChange transactions separately", async ({
  setupEditor,
}) => {
  const appendText = createExtension(() => ({
    key: "appendText",
    prosemirrorPlugins: [
      new Plugin({
        appendTransaction(transactions, _oldState, newState) {
          if (transactions.some((tr) => tr.getMeta("appendText"))) {
            return newState.tr.insertText("Two").setMeta("appendedText", true);
          }
          return null;
        },
      }),
    ],
  }));
  const { editor } = await setupEditor({
    mountType: "dom",
    extensions: [appendText()],
  });
  const reportChange =
    vi.fn<(tr: Transaction, appended: readonly Transaction[]) => void>();
  editor.onChange((_editor, change) =>
    reportChange(change.tr, change.appendedTransactions),
  );

  editor.transact((tr) => tr.insertText("One").setMeta("appendText", true));

  expect(reportChange).toHaveBeenCalledOnce();
  const call = reportChange.mock.calls[0]!;
  expect(call[0].doc.textContent).toBe("One");
  expect(call[0].getMeta("appendText")).toBe(true);
  expect(call[1]).toHaveLength(1);
  expect(call[1][0]?.doc.textContent).toBe("OneTwo");
  expect(call[1][0]?.getMeta("appendedText")).toBe(true);
});

it("onBeforeChange", async ({ setupEditor }) => {
  const { editor } = await setupEditor({ mountType: "dom" });
  const onChange = vi.fn();
  editor.onBeforeChange(({ getChanges }) => {
    onChange(getChanges());
    return true;
  });
  editor.replaceBlocks(editor.document, [
    {
      type: "paragraph",
      content: [{ text: "Hello", styles: {}, type: "text" }],
    },
  ]);
  expect(onChange).toHaveBeenCalledOnce();
  expect(onChange.mock.calls[0]?.[0]).toMatchInlineSnapshot(`
    [
      {
        "block": {
          "children": [],
          "content": [
            {
              "styles": {},
              "text": "Hello",
              "type": "text",
            },
          ],
          "id": "1",
          "props": {
            "backgroundColor": "default",
            "textAlignment": "left",
            "textColor": "default",
          },
          "type": "paragraph",
        },
        "prevBlock": undefined,
        "source": {
          "type": "local",
        },
        "type": "insert",
      },
      {
        "block": {
          "children": [],
          "content": [],
          "id": "0",
          "props": {
            "backgroundColor": "default",
            "textAlignment": "left",
            "textColor": "default",
          },
          "type": "paragraph",
        },
        "prevBlock": undefined,
        "source": {
          "type": "local",
        },
        "type": "delete",
      },
    ]
  `);
});

// New blocks get their ID after `onBeforeChange`, so `getChanges` sees them
// without one.
it.for([
  {
    action: "Enter in a line",
    cursor: 5,
    keys: "{Enter}",
    result: ["On", "e", "Two"],
  },
  {
    action: "Enter at the start of a line",
    cursor: 3,
    keys: "{Enter}",
    result: ["", "One", "Two"],
  },
  {
    action: "deleting everything",
    cursor: 3,
    keys: "{ControlOrMeta>}aa{/ControlOrMeta}{Backspace}",
    result: [""],
  },
])(
  "onBeforeChange can read the changes of $action",
  async ({ cursor, keys, result }, { setupEditor }) => {
    const { editor } = await setupEditor({
      mountType: "dom",
      initialContent: [
        { id: "one", type: "paragraph", content: "One" },
        { id: "two", type: "paragraph", content: "Two" },
      ],
      trailingBlock: false,
    });
    const types = new Set<string>();
    editor.onBeforeChange(({ getChanges }) => {
      getChanges().forEach((change) => types.add(change.type));
    });
    editor.focus();
    editor._tiptapEditor.commands.setTextSelection(cursor);

    await userEvent.keyboard(keys);

    await expect
      .poll(() =>
        editor.document.map((block) =>
          (block.content as { text: string }[])
            .map(({ text }) => text)
            .join(""),
        ),
      )
      .toEqual(result);
    expect(types).toContain("insert");
  },
);

it("onBeforeChange reports a new block once, and can't stop it getting an ID", async ({
  setupEditor,
}) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    initialContent: [{ id: "one", type: "paragraph", content: "One" }],
    trailingBlock: false,
  });
  const types: string[] = [];
  editor.onBeforeChange(({ getChanges }) => {
    const changes = getChanges().map((change) => change.type);
    types.push(...changes);
    return !changes.includes("delete");
  });
  editor.focus();
  editor._tiptapEditor.commands.setTextSelection(5);

  await userEvent.keyboard("{Enter}");

  await expect.poll(() => editor.document).toHaveLength(2);
  expect(types).toEqual(["insert", "update"]);
  // Only found if the block in the editor has this ID.
  expect(editor.getBlock(editor.document[1].id)).toBeDefined();
});
