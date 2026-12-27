import { describe, expect, type TestContext } from "vite-plus/test";
import * as Y from "yjs";

import type { SetupEditor } from "../../../../../tests/src/commands/browser/setupEditor.js";
import { BlockNoteSchema } from "../../blocks/BlockNoteSchema.js";
import { CommentsExtension } from "../../comments/extension.js";
import { DefaultThreadStoreAuth } from "../../comments/threadstore/DefaultThreadStoreAuth.js";
import { createInlineContentSpec } from "../../schema/index.js";
import { YjsThreadStore } from "../comments/YjsThreadStore.js";
import { withCollaboration } from "./index.js";

const schema = BlockNoteSchema.create().extend({
  inlineContentSpecs: {
    mention: createInlineContentSpec(
      {
        type: "mention",
        content: "none",
        propSchema: { user: { default: "" }, commentMarks: { default: "" } },
      },
      {
        render: ({ props }) => {
          const dom = document.createElement("span");
          dom.textContent = `@${props.user}`;
          return { dom };
        },
      },
    ),
  },
});

type Fixtures = {
  setupEditor: SetupEditor;
  onTestFinished: TestContext["onTestFinished"];
};

/** Opens the document in a new client, which only has what Yjs stores. */
async function openClient(
  { setupEditor, onTestFinished }: Fixtures,
  { from, comments = true }: { from?: Y.Doc; comments?: boolean } = {},
) {
  const doc = new Y.Doc();
  onTestFinished(() => doc.destroy());
  if (from) {
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(from));
  }
  const threadStore = new YjsThreadStore(
    "author",
    doc.getMap("threads"),
    new DefaultThreadStoreAuth("author", "editor"),
  );
  const { editor } = await setupEditor({
    mountType: "dom",
    ...withCollaboration({
      schema,
      trailingBlock: false,
      extensions: comments
        ? [CommentsExtension({ threadStore, resolveUsers: async () => [] })]
        : [],
      collaboration: {
        fragment: doc.getXmlFragment("doc"),
        user: { name: "Author", color: "#ff0000" },
      },
    }),
  });

  return {
    doc,
    editor,
    threadStore,
    /** The thread IDs on the mention, and whether each is highlighted. */
    mentionComments: () => {
      const comments: { threadId: string; orphan: boolean }[] = [];
      editor.prosemirrorState.doc.descendants((node) => {
        if (node.type.name === "mention") {
          comments.push(...node.marks.map((mark) => mark.attrs as any));
        }
      });
      return comments;
    },
    async commentOnEverything() {
      editor._tiptapEditor.commands.selectAll();
      await editor.getExtension(CommentsExtension)!.createThread({
        initialComment: { body: "Review this" },
      });
      return [...threadStore.getThreads().keys()].at(-1)!;
    },
  };
}

async function openClientWithMention(fixtures: Fixtures) {
  const client = await openClient(fixtures);
  client.editor.replaceBlocks(client.editor.document, [
    {
      id: "paragraph",
      type: "paragraph",
      content: ["Ask ", { type: "mention", props: { user: "Ada" } }, " first"],
    },
  ]);
  return client;
}

describe("InlineContentCommentsExtension", () => {
  it("keeps comments on inline content without content after a reload", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const fixtures = { setupEditor, onTestFinished };
    const client = await openClientWithMention(fixtures);
    const threadIds = [
      await client.commentOnEverything(),
      await client.commentOnEverything(),
    ];

    const reloaded = await openClient(fixtures, { from: client.doc });

    expect(reloaded.mentionComments()).toEqual(
      threadIds.map((threadId) => ({ threadId, orphan: false })),
    );
    // The stored comments aren't part of the inline content.
    expect(reloaded.editor.document).toEqual(client.editor.document);
    expect(reloaded.editor.blocksToHTMLLossy()).not.toContain(threadIds[0]);
  });

  it("sends added, resolved and removed comments to other clients", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const fixtures = { setupEditor, onTestFinished };
    const client = await openClientWithMention(fixtures);
    const other = await openClient(fixtures, { from: client.doc });
    client.doc.on("update", (update) => Y.applyUpdate(other.doc, update));

    const threadId = await client.commentOnEverything();
    expect(other.mentionComments()).toEqual([{ threadId, orphan: false }]);

    await client.threadStore.resolveThread({ threadId });
    expect(other.mentionComments()).toEqual([{ threadId, orphan: true }]);

    client.editor.transact((tr) =>
      tr.removeMark(0, tr.doc.content.size, tr.doc.type.schema.marks.comment),
    );
    expect(other.mentionComments()).toEqual([]);
  });

  it("keeps the comments when a client without comments edits the document", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const fixtures = { setupEditor, onTestFinished };
    const client = await openClientWithMention(fixtures);
    const threadId = await client.commentOnEverything();

    const plain = await openClient(fixtures, {
      from: client.doc,
      comments: false,
    });
    plain.editor.insertBlocks([{ type: "paragraph" }], "paragraph");
    const reloaded = await openClient(fixtures, { from: plain.doc });

    expect(reloaded.mentionComments()).toEqual([{ threadId, orphan: false }]);
  });

  it("doesn't overwrite a prop that is also called commentMarks", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const fixtures = { setupEditor, onTestFinished };
    const client = await openClient(fixtures);
    client.editor.replaceBlocks(client.editor.document, [
      {
        type: "paragraph",
        content: [{ type: "mention", props: { commentMarks: "keep me" } }],
      },
    ]);
    const mentionProps = (editor: typeof client.editor) =>
      (editor.document[0].content as any)[0].props;
    expect(mentionProps(client.editor).commentMarks).toBe("keep me");

    const threadId = await client.commentOnEverything();
    const reloaded = await openClient(fixtures, { from: client.doc });

    expect(mentionProps(reloaded.editor).commentMarks).toBe("keep me");
    expect(reloaded.mentionComments()).toEqual([{ threadId, orphan: false }]);
  });

  it("ignores malformed comments from other clients", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const fixtures = { setupEditor, onTestFinished };
    const client = await openClientWithMention(fixtures);
    await client.commentOnEverything();
    const [mention] = client.doc
      .getXmlFragment("doc")
      .createTreeWalker(
        (node) => node instanceof Y.XmlElement && node.nodeName === "mention",
      ) as Iterable<Y.XmlElement>;

    for (const value of ["{", "null", '[null, { "threadId": 1 }]']) {
      mention.setAttribute("__blocknoteCommentMarks", value);
      const reloaded = await openClient(fixtures, { from: client.doc });
      expect(reloaded.mentionComments()).toEqual([]);
      expect(reloaded.editor.document).toHaveLength(1);
    }
  });
});
