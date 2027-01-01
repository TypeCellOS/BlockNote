import type { BlockNoteEditor } from "@blocknote/core";
import {
  CommentsExtension,
  DefaultThreadStoreAuth,
} from "@blocknote/core/comments";
import { describe, expect } from "vite-plus/test";
import * as Y from "yjs";
import { YjsThreadStore } from "../yjs/comments/YjsThreadStore.js";
import { withCollaboration } from "../yjs/extensions/index.js";

function copySelection(editor: BlockNoteEditor) {
  const clipboardData = new DataTransfer();
  const event = new ClipboardEvent("copy", {
    bubbles: true,
    cancelable: true,
  });
  Object.defineProperty(event, "clipboardData", { value: clipboardData });
  editor.domElement!.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);
  return {
    clipboardHTML: clipboardData.getData("blocknote/html"),
    externalHTML: clipboardData.getData("text/html"),
    markdown: clipboardData.getData("text/plain"),
  };
}

function pasteAtEndOfTarget(editor: BlockNoteEditor, html: string) {
  editor.setTextCursorPosition("target", "end");
  editor.pasteHTML(html, true);
}

function commentedText(editor: BlockNoteEditor) {
  return Array.from(
    editor.domElement!.querySelectorAll(".bn-thread-mark"),
    (mark) => mark.textContent,
  );
}

describe("CommentsExtension", () => {
  const it = globalThis.it.extend<{
    commentedEditor: { editor: BlockNoteEditor; threadId: string };
  }>({
    commentedEditor: async (
      { setupEditor, selectText, onTestFinished },
      use,
    ) => {
      const doc = new Y.Doc();
      onTestFinished(() => doc.destroy());
      const threadStore = new YjsThreadStore(
        "author",
        doc.getMap("threads"),
        new DefaultThreadStoreAuth("author", "editor"),
      );
      const { editor } = await setupEditor({
        mountType: "dom",
        initialContent: [
          { type: "paragraph", content: "Hello world" },
          { id: "target", type: "paragraph", content: "target" },
        ],
        trailingBlock: false,
        extensions: [
          CommentsExtension({ threadStore, resolveUsers: async () => [] }),
        ],
      });
      selectText(editor, "Hello");
      await editor.getExtension(CommentsExtension)!.createThread({
        initialComment: { body: "Review this" },
      });
      const [threadId] = threadStore.getThreads().keys();
      expect(threadId).toBeDefined();
      expect(commentedText(editor)).toEqual(["Hello"]);
      selectText(editor, "Hello");
      await use({ editor, threadId });
    },
  });

  it("doesn't put comment marks or thread IDs on the clipboard", ({
    commentedEditor: { editor, threadId },
  }) => {
    const { clipboardHTML, externalHTML, markdown } = copySelection(editor);
    for (const html of [clipboardHTML, externalHTML]) {
      expect(html).toContain("Hello");
      expect(html).not.toContain("bn-thread-mark");
      expect(html).not.toContain("data-bn-thread-id");
      expect(html).not.toContain(threadId);
    }
    expect(markdown).toBe("Hello\n");
    // Serializing the selection must not change the original anchor.
    expect(commentedText(editor)).toEqual(["Hello"]);
  });

  it("doesn't paste the comment of copied text", ({
    commentedEditor: { editor },
  }) => {
    const { clipboardHTML } = copySelection(editor);
    pasteAtEndOfTarget(editor, clipboardHTML);

    expect(editor.document[1].content).toMatchObject([
      { type: "text", text: "targetHello" },
    ]);
    // The comment stays on the original text only.
    expect(commentedText(editor)).toEqual(["Hello"]);
  });

  it("doesn't strip comment marks from incoming HTML", ({
    commentedEditor: { editor, threadId },
  }) => {
    pasteAtEndOfTarget(
      editor,
      `<p><span class="bn-thread-mark" data-bn-thread-id="${threadId}">Hello</span></p>`,
    );

    expect(commentedText(editor)).toEqual(["Hello", "Hello"]);
  });
});

describe("CommentsExtension with threads that load after the editor", () => {
  const commented = "plain bold plain";
  const nextTask = () => new Promise((resolve) => setTimeout(resolve, 0));

  /** The text that currently shows as commented. */
  function highlightedText(editor: BlockNoteEditor) {
    let text = "";
    editor.prosemirrorState.doc.descendants((node) => {
      const highlighted = node.marks.some(
        (mark) => mark.type.name === "comment" && !mark.attrs.orphan,
      );
      if (node.isText && highlighted) {
        text += node.text;
      }
    });
    return text;
  }

  // A document with one comment. Its threads live in a second Y.Doc, so that a
  // client can have the content before it has the threads.
  const it = globalThis.it.extend<{
    openClient: (
      clientID: number,
      onWrite?: (update: Uint8Array) => void,
    ) => Promise<{
      editor: BlockNoteEditor;
      content: Y.Doc;
      loadThreads: () => Promise<void>;
    }>;
    savedThreads: Y.Doc;
  }>({
    savedThreads: async ({ onTestFinished }, use) => {
      const doc = new Y.Doc();
      onTestFinished(() => doc.destroy());
      await use(doc);
    },
    openClient: async ({ setupEditor, savedThreads, onTestFinished }, use) => {
      async function open(content: Y.Doc, threads: Y.Doc) {
        const threadStore = new YjsThreadStore(
          "author",
          threads.getMap("threads"),
          new DefaultThreadStoreAuth("author", "editor"),
        );
        const { editor } = await setupEditor({
          ...withCollaboration({
            collaboration: {
              fragment: content.getXmlFragment("doc"),
              user: { name: "author", color: "#000000" },
            },
            extensions: [
              CommentsExtension({ threadStore, resolveUsers: async () => [] }),
            ],
          }),
          mountType: "dom",
        });
        await nextTask();
        return { editor, threadStore };
      }

      const saved = new Y.Doc();
      saved.clientID = 100;
      onTestFinished(() => saved.destroy());
      const author = await open(saved, savedThreads);
      author.editor.replaceBlocks(author.editor.document, [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "plain ", styles: {} },
            { type: "text", text: "bold", styles: { bold: true } },
            { type: "text", text: " plain", styles: {} },
          ],
        },
      ]);
      author.editor._tiptapEditor.commands.selectAll();
      await author.editor.getExtension(CommentsExtension)!.createThread({
        initialComment: { body: "Review this" },
      });
      await nextTask();
      expect(highlightedText(author.editor)).toBe(commented);
      author.editor.unmount();

      await use(async (clientID, onWrite) => {
        const content = new Y.Doc();
        content.clientID = clientID;
        onTestFinished(() => content.destroy());
        Y.applyUpdate(content, Y.encodeStateAsUpdate(saved));
        // Listen before the editor mounts, to see what opening it writes.
        content.on("update", (update: Uint8Array, origin: unknown) => {
          if (origin !== "remote") {
            onWrite?.(update);
          }
        });
        const threads = new Y.Doc();
        onTestFinished(() => threads.destroy());
        const { editor } = await open(content, threads);
        return {
          editor,
          content,
          loadThreads: async () => {
            Y.applyUpdate(threads, Y.encodeStateAsUpdate(savedThreads));
            await nextTask();
          },
        };
      });
    },
  });

  it("doesn't write to the document while the threads are loading", async ({
    openClient,
  }) => {
    let writes = 0;
    const client = await openClient(1, () => writes++);
    expect(highlightedText(client.editor)).toBe(commented);

    await client.loadThreads();

    expect(highlightedText(client.editor)).toBe(commented);
    expect(writes).toBe(0);
  });

  it("keeps the comment when several clients load it at the same time", async ({
    openClient,
  }) => {
    // Updates each client has sent that another has not received yet.
    const queues = new Map<string, Uint8Array[]>();
    const clients: Awaited<ReturnType<typeof openClient>>[] = [];
    for (const id of [0, 1, 2]) {
      const routes = [0, 1, 2]
        .filter((other) => other !== id)
        .map((other) => `${id}>${other}`);
      for (const route of routes) {
        queues.set(route, []);
      }
      clients.push(
        await openClient(id + 1, (update) =>
          routes.forEach((route) => queues.get(route)!.push(update)),
        ),
      );
    }

    async function deliver(route: string) {
      const update = queues.get(route)!.shift();
      if (update) {
        const to = clients[Number(route.split(">")[1])];
        Y.applyUpdate(to.content, update, "remote");
        await nextTask();
      }
    }

    // A fixed delivery order. "T2": client 2 receives the threads. "0>1":
    // client 1 receives the next update of client 0.
    const order =
      "2>0 T2 0>2 2>0 2>1 0>2 1>0 T1 T0 0>2 2>1 1>2 1>0 1>0 1>2 1>2 1>2 1>0 0>2 0>1 2>0 0>1 2>1 0>1 0>1";
    for (const step of order.split(" ")) {
      if (step.startsWith("T")) {
        await clients[Number(step.slice(1))].loadThreads();
      } else {
        await deliver(step);
      }
    }
    for (const route of queues.keys()) {
      while (queues.get(route)!.length > 0) {
        await deliver(route);
      }
    }

    for (const client of clients) {
      expect(highlightedText(client.editor)).toBe(commented);
    }
  });

  it("still orphans an anchor whose thread is gone once threads load", async ({
    openClient,
    savedThreads,
  }) => {
    // Replace the document's thread with an unrelated one.
    const threads = savedThreads.getMap<Y.Map<unknown>>("threads");
    const [[id, thread]] = [...threads];
    threads.set("another-thread", thread.clone());
    threads.delete(id);

    const client = await openClient(1);
    await client.loadThreads();

    expect(highlightedText(client.editor)).toBe("");
  });
});
