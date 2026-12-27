import { type PartialBlock, type User } from "@blocknote/core";
import {
  CommentsExtension,
  DefaultThreadStoreAuth,
} from "@blocknote/core/comments";
import { YjsThreadStore } from "@blocknote/core/y";
import * as Y from "@y/y";
import { describe, expect } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { ThreadsSidebar } from "./ThreadsSidebar.js";

const user: User = { id: "user", username: "Test user", avatarUrl: "" };

function setupThreadStore(onTestFinished: (cleanup: () => void) => void) {
  const doc = new Y.Doc();
  onTestFinished(() => doc.destroy());
  const threads = doc.get("threads");
  const threadStore = new YjsThreadStore(
    user.id,
    threads,
    new DefaultThreadStoreAuth(user.id, "editor"),
  );

  return {
    threadStore,
    clearComments(this: void, threadId: string, createdAt?: Date) {
      // Publish an empty comment list without deleting the thread, as a custom
      // store can do while synchronizing comments separately from threads.
      doc.transact(() => {
        const thread = threads.getAttr(threadId);
        if (createdAt) {
          thread.setAttr("createdAt", createdAt.getTime());
        }
        thread.getAttr("comments").delete(0, 1);
      });
    },
  };
}

function commentBody(content: string): PartialBlock[] {
  return [{ type: "paragraph", content }];
}

describe("ThreadsSidebar", () => {
  describe("integration", () => {
    it("keeps an empty thread selectable until its comments arrive", async ({
      setupEditor,
      selectText,
      onTestFinished,
    }) => {
      const { threadStore, clearComments } = setupThreadStore(onTestFinished);
      const { editor } = await setupEditor({
        initialContent: commentBody("First anchor and Second anchor"),
        extensions: [
          CommentsExtension({
            threadStore,
            resolveUsers: async () => [user],
          }),
        ],
        children: <ThreadsSidebar filter="all" sort="recent-activity" />,
      });
      const comments = editor.getExtension(CommentsExtension)!;
      selectText(editor, "First anchor");
      await comments.createThread({
        initialComment: { body: commentBody("Initial comment") },
      });
      const [threadId] = threadStore.getThreads().keys();
      selectText(editor, "Second anchor");
      await comments.createThread({
        initialComment: { body: commentBody("Another thread") },
      });

      clearComments(threadId, new Date("2025-01-01"));

      function cards() {
        return Array.from(
          document.querySelectorAll(".bn-threads-sidebar .bn-thread"),
          (card) => card.textContent,
        );
      }

      await expect
        .poll(cards)
        .toEqual([
          expect.stringContaining("Second anchor"),
          expect.stringContaining("First anchor"),
        ]);
      await expect
        .element(page.getByText("Initial comment", { exact: true }))
        .not.toBeInTheDocument();
      function firstMark() {
        return Array.from(document.querySelectorAll(".bn-thread-mark")).find(
          (mark) => mark.textContent === "First anchor",
        );
      }
      await page.elementLocator(firstMark()!).click();
      function floatingThread() {
        return document.querySelector(
          ".bn-thread:not(.bn-threads-sidebar .bn-thread)",
        );
      }
      await expect
        .poll(() => floatingThread()?.querySelector(".bn-thread-composer"))
        .toBeTruthy();

      await threadStore.addComment({
        threadId,
        comment: { body: commentBody("Comment arrived") },
      });

      await expect.poll(() => cards()[0]).toContain("Comment arrived");
      await expect
        .poll(() => floatingThread()?.textContent)
        .toContain("Comment arrived");

      await threadStore.deleteThread({ threadId });

      await expect
        .poll(() => firstMark()?.getAttribute("data-orphan"))
        .toBe("true");
      await expect.poll(floatingThread).toBeNull();
      await expect.poll(cards).toHaveLength(1);
    });

    it("keeps the Ariakit reply toolbar reachable in a narrow sidebar", async ({
      setupEditor,
      pressKey,
      onTestFinished,
    }) => {
      const { threadStore } = setupThreadStore(onTestFinished);
      const thread = await threadStore.createThread({
        initialComment: { body: commentBody("Review this") },
      });
      const { editor } = await setupEditor({
        skin: "ariakit",
        props: { comments: false },
        extensions: [
          CommentsExtension({ threadStore, resolveUsers: async () => [user] }),
        ],
        children: (
          <div style={{ width: 360 }}>
            <ThreadsSidebar filter="all" />
          </div>
        ),
      });
      editor.getExtension(CommentsExtension)!.selectThread(thread.id, false);

      const sidebar = document.querySelector<HTMLElement>(
        ".bn-threads-sidebar",
      )!;
      const controls = page.elementLocator(sidebar);
      await controls.getByRole("textbox").fill("A reply");
      await pressKey("Shift+ArrowLeft");
      const link = controls.getByRole("button", {
        name: editor.dictionary.formatting_toolbar.link.tooltip,
        exact: true,
      });
      await expect.element(link).toBeVisible();
      // A locator click can scroll the sidebar horizontally to reveal the button.
      // Check its hit target first, while the sidebar is still at its origin.
      await expect
        .poll(() => {
          const button = link.element();
          const bounds = button.getBoundingClientRect();
          return button.contains(
            document.elementFromPoint(
              bounds.left + bounds.width / 2,
              bounds.top + bounds.height / 2,
            ),
          );
        })
        .toBe(true);
      expect(sidebar.scrollWidth).toBe(sidebar.clientWidth);
    });

    it("shows a resolved empty thread while its resolving user loads", async ({
      setupEditor,
      onTestFinished,
    }) => {
      const { threadStore, clearComments } = setupThreadStore(onTestFinished);
      const thread = await threadStore.createThread({
        initialComment: { body: commentBody("Initial comment") },
      });
      clearComments(thread.id);
      await threadStore.resolveThread({ threadId: thread.id });
      const users = Promise.withResolvers<User[]>();
      await setupEditor({
        extensions: [
          CommentsExtension({
            threadStore,
            resolveUsers: () => users.promise,
          }),
        ],
        children: <ThreadsSidebar filter="resolved" sort="recent-activity" />,
      });

      await expect
        .poll(() =>
          document.querySelector(".bn-threads-sidebar .bn-resolved-text"),
        )
        .not.toBeNull();

      users.resolve([user]);

      await expect.element(page.getByText(user.username)).toBeVisible();
    });
  });
});
